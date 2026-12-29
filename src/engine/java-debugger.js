/**
 * java-debugger.js — JavaDebugger
 *
 * 共通コアの TraceDebugger の派生クラス。プログラムを最後まで実行してトレースを作り、ステップ操作
 * （stepIn/Over/Out/Back・humanStep・continue）は TraceDebugger のものを使う。humanStep の停止点は
 * JAVA_NODE_CATEGORIES で決まる。
 */
import { TraceDebugger, ExecutionError, finalizePartialTrace } from 'js-interpreter/core';
import { parse } from './parse.js';
import { check } from './check.js';
import { evaluate, createRecorder, createRuntime, buildClasses, MAX_CALL_DEPTH } from './interpreter.js';
import { JavaError, JavaCompileError } from './values.js';
import { toJavaException, throwableString, throwableMessage } from './objects.js';
import { resetRandom } from './builtins.js';
import { registerEnglish } from './messages-en.js';
import { DeadlockError, PoolNotShutdownError } from './threads.js';

/**
 * Java のノード型の役割（共通コアの NodeCategories）。ADR-003
 * - 宣言・代入・++/--・return・throw の exit、拡張 for の各回（LoopBinding）、catch（CatchBinding）、
 *   switch の当てはまった case（CaseMatch）、フィールドの初期化（FieldDeclaration）で止まる
 * - コンストラクタの呼び出し（new）も、メソッドの呼び出しと同じく、入る・本体の最初の文・出るで止まる
 */
export const JAVA_NODE_CATEGORIES = Object.freeze({
  stopOnExit: ['VariableDeclaration', 'AssignmentExpression', 'UpdateExpression', 'ReturnStatement', 'ThrowStatement',
    'LoopBinding', 'CatchBinding', 'CaseMatch', 'FieldDeclaration'],
  // LambdaCall：forEach などがラムダ式を呼ぶ 1 回（ADR-010）。ResourceClose：try (資源) が資源の close() を呼ぶ 1 回（ADR-020）
  // IteratorCall：拡張 for が自作の Iterable の iterator()・hasNext()・next() を呼ぶ 1 回（ADR-021）
  call:       ['CallExpression', 'NewExpression', 'LambdaCall', 'ResourceClose', 'IteratorCall'],
  block:      ['BlockStatement'],
  branch:     ['IfStatement', 'ConditionalExpression'],
  condLoop:   ['WhileStatement', 'DoWhileStatement'],
  forLoop:    ['ForStatement'],
  forInit:    ['VariableDeclaration'],
  exprStmt:   ['ExpressionStatement'],
});

/** よく出る実行時の例外の、初学者向けの説明（Phase 3 で messages-en.js と合わせて整える） */
const EXCEPTION_HINTS = {
  ArrayIndexOutOfBoundsException: '配列の範囲の外の添字を使いました',
  StringIndexOutOfBoundsException: '文字列の範囲の外の位置を使いました',
  NullPointerException: 'null（何も指していない参照）のフィールドやメソッドを使いました',
  NumberFormatException: '数として読めない文字列を数に変換しようとしました',
  NegativeArraySizeException: '配列の長さに負の数を指定しました',
  ArrayStoreException: '配列に、その配列の要素の型ではない値を入れようとしました',
  ClassCastException: 'その型には変換（キャスト）できません',
  // 本物の Java はもっと深くまで動くので、止まらない再帰と決めつけない（台帳 XR-018。CppVisualizer の ADR-004 追記と同じ考え）
  StackOverflowError: `メソッドの呼び出しが深くなりすぎました（このツールで扱える深さは ${MAX_CALL_DEPTH.toLocaleString()} 段までです）。`
    + '再帰が止まっていない可能性があります。止まる再帰なら、本物の Java ではもっと深くまで動きます',
  InputMismatchException: '入力欄の値を、読もうとした型（int など）として読めませんでした',
  DateTimeException: '日付や時刻にできない値です',
  DateTimeParseException: '文字列を日付や時刻として読めませんでした（LocalDate.parse は 2026-01-05 の形で書きます）',
  UnsupportedTemporalTypeException: '日付だけの値の時刻や、時刻だけの値の日付は扱えません',
  NoSuchElementException: '入力欄に、読む値（行）がもうありません',
};

/** ArithmeticException の説明は、メッセージで決まる（0 での割り算と、Math.addExact などのあふれ。プログラムが自分で作ったものには付けない） */
const ARITHMETIC_HINTS = {
  '/ by zero': '整数を 0 で割りました',
  'integer overflow': '結果が int の範囲（-2147483648〜2147483647）に収まりません',
  'long overflow': '結果が long の範囲（-9223372036854775808〜9223372036854775807）に収まりません',
  'Overflow to represent absolute value of Integer.MIN_VALUE': 'int の最小の値の絶対値は、int の範囲（-2147483648〜2147483647）に収まりません',
  'Overflow to represent absolute value of Long.MIN_VALUE': 'long の最小の値の絶対値は、long の範囲（-9223372036854775808〜9223372036854775807）に収まりません',
};

/** 捕まえられなかった例外のメッセージ（日本語の説明＋Java の表示）。detail はエンジンが作った具体的な説明（NullPointerException） */
function uncaughtMessage(exc, loc, detail = null) {
  const hint = detail ?? (exc.cls.name === 'ArithmeticException' ? ARITHMETIC_HINTS[throwableMessage(exc)] : EXCEPTION_HINTS[exc.cls.name]);
  const where = loc ? `（${loc.line}行目）` : '';
  return `実行時エラー${where}: ${hint ? `${hint}。` : ''}${throwableString(exc)}`;
}

/**
 * Java のソースを実行してトレースを作る。
 * @param {string} source
 * @param {{ maxSteps?: number, stdin?: string, trackWrites?: boolean }} [options] stdin：Scanner が読む入力欄の内容（ADR-005）。
 *   trackWrites：書き込みを数えて外側のフレームを写さずに済ませる（既定。false は比べるテストに使う。ADR-014）
 * @returns {{ ast, trace, consoleLogs }}
 * @throws {JavaSyntaxError|JavaCompileError|ExecutionError}
 */
export function runJava(source, { maxSteps = 100_000, stdin = '', trackWrites = true } = {}) {
  const ast = parse(source);
  const classes = buildClasses(ast);
  check(ast, classes);
  resetRandom();
  const recorder = createRecorder(maxSteps, { trackWrites });   // trackWrites: false は比べるテスト用（ADR-014）
  const rt = createRuntime(recorder, classes, { stdin });
  try {
    // 評価器はジェネレーター（駆動役で回す。ADR-013）。スレッドごとに駆動役を持ち、止まる所で切り替える（ADR-023）
    rt.threads.run(evaluate(ast, rt.global, rt, 0, 0));
  } catch (e) {
    let err = e;
    if (e instanceof DeadlockError) {
      // 本物は止まったまま返らない。どのスレッドが何を待っているかを書いて終える（ADR-023 追記の例 5）
      const ja = e.waiting.map(t => `${t.name} は ${t.why?.ja ?? '何か'}`).join('、');
      const en = e.waiting.map(t => `${t.name} waits for ${t.why?.en ?? 'something'}`).join('; ');
      err = new Error(`どのスレッドも進めません（デッドロック）。${ja}を待っています`);
      registerEnglish(err.message, `deadlock: no thread can proceed (${en})`);
      // ライブラリの error（runtime-error・type 'Deadlock'。位置は最後に動いていた所。Go と同じ。ADR-023 追記（ライブラリ））
      err.threadError = { type: 'Deadlock', en: `deadlock: no thread can proceed (${en})`, loc: recorder.trace.at(-1)?.loc ?? null };
    }
    if (e instanceof PoolNotShutdownError) {
      // 本物は、プールのスレッドが仕事を待ち続けて終わらない（ADR-023 追記・★8 案 a）
      const names = e.pools.map(p => `pool-${p.num}`).join('・');
      err = new Error(`プール ${names} の shutdown() を呼んでいないので、本物のプログラムはここで終わらず、プールのスレッドが仕事を待ち続けます（使い終わったら shutdown() を呼びます）`);
      const en = `the program does not terminate: ${e.pools.map(p => `pool-${p.num}`).join(', ')} was not shut down`;
      registerEnglish(err.message, en);
      // ライブラリの error（runtime-error・type 'PoolNotShutdown'。位置はプールを作った所）
      err.threadError = { type: 'PoolNotShutdown', en, loc: e.pools[0].loc ?? null };
    }
    if (e instanceof RangeError && /call stack|too much recursion/i.test(e.message)) {
      err = new JavaError('StackOverflowError', null, recorder.trace[recorder.trace.length - 1]?.loc);
      // JS のスタックがあふれるのは、組み込みのメソッドから呼び戻す所（入れ子の駆動役）が深く入れ子になったときだけ
      // （ADR-013 の決定の 3）。上限の 1,200 段より浅い所で止まるので、説明を分ける
      err.hint = '組み込みのメソッド（文字列の連結・println・sort など）の中から呼んだ toString・equals・compareTo・ラムダ式などの'
        + '入れ子が、このツールで扱える深さを超えました（ほかの呼び出しより浅い所で止まります）。'
        + '再帰が止まっていない可能性があります。止まる再帰なら、本物の Java ではもっと深くまで動きます';
    }
    // コンパイルエラー（実行してから見つかったもの）は、ソースの誤りとして扱う
    if (err instanceof JavaCompileError) throw err;
    const exc = err instanceof RangeError ? null : toJavaException(err);
    if (exc) {
      const wrapped = new Error(uncaughtMessage(exc, err.loc, err.hint ?? null));
      // 英語表示：本物の JVM と同じ 1 行に、行番号を添える（ADR-006）
      registerEnglish(wrapped.message, `Exception in thread "main" ${throwableString(exc)}${err.loc ? ` (line ${err.loc.line})` : ''}`);
      wrapped.javaException = throwableString(exc);
      wrapped.javaClass = exc.cls.binaryName;   // getClass().getName() と同じ名前（入れ子のクラスは Main$E。ADR-017 決定 2）
      wrapped.javaMessage = throwableMessage(exc);   // getMessage()（ライブラリの英語の error.message。ADR-017 決定 3）
      wrapped.javaLoc = err.loc ?? null;
      err = wrapped;
    }
    const ex = new ExecutionError(err, source, finalizePartialTrace(recorder.trace), ast, recorder.consoleLogs);
    Object.defineProperty(ex, 'runtime', { value: rt });   // ライブラリの repr が、実行の終わりの状態で toString() を呼ぶ（ADR-017 決定 5）
    throw ex;
  }
  return { ast, trace: recorder.trace, consoleLogs: recorder.consoleLogs, runtime: rt };
}

export class JavaDebugger extends TraceDebugger {
  static nodeCategories = JAVA_NODE_CATEGORIES;

  /**
   * @param {string} source
   * @param {{ maxSteps?: number }} [options]
   */
  constructor(source, options = {}) {
    const maxSteps = options.maxSteps ?? 100_000;
    const { ast, trace, consoleLogs } = runJava(source, { maxSteps, stdin: options.stdin ?? '' });
    super({ source, trace, ast, consoleLogs, maxSteps });
  }
}

export { ExecutionError };
