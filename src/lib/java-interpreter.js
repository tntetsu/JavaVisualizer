/**
 * java-interpreter.js — インタープリター単体の配布物（java-interpreter）の入口（ADR-017）
 *
 * ここから export するものだけを約束する（docs/library.md）。エンジンの内部（runJava・JavaDebugger・値のクラス）は
 * 直接は公開しない。画面（JavaVisualizer）は今までどおりエンジンを直接使う。
 *
 *   import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-0.1.0.js';
 *   const result = run('public class Main { public static void main(String[] args) { System.out.println(1 + 2); } }');
 *   result.status   // 'ok'
 *   result.output   // ['3']
 *   result.trace    // 式の評価の単位のイベントの配列
 *
 * scripts/build-lib.mjs が、共通コアと @lezer/java を中に含めた 1 つの ES モジュールにする。
 */
import { ExecutionError, joinConsoleLines } from 'js-interpreter/core';
import { runJava, JavaDebugger } from '../engine/java-debugger.js';
import { JavaSyntaxError } from '../engine/parse.js';
import { JavaCompileError } from '../engine/values.js';
import { isSignal } from '../engine/interpreter.js';
import { createEncoder, runtimes } from './to-json.js';
import { VERSION } from './version.js';

export { VERSION };
export { toJSON, repr, typeName } from './to-json.js';

/* global __JAVA_INTERPRETER_BUILD__ */
/**
 * 作ったときの情報。配布物では scripts/build-lib.mjs が埋める（共通コアのタグ・コミット、JavaVisualizer のコミット）。
 * ソースから直接使ったときは source: true
 */
export const BUILD = Object.freeze(typeof __JAVA_INTERPRETER_BUILD__ !== 'undefined'
  ? __JAVA_INTERPRETER_BUILD__
  : { version: VERSION, core: null, coreCommit: null, commit: null, source: true });

const MAX_STEPS_MESSAGE = /^\[MaxSteps\]/;

/**
 * @typedef {Object} RunResult
 * @property {'ok'|'syntax-error'|'runtime-error'|'step-limit'|'internal-error'} status
 * @property {string} source
 * @property {Object[]} trace         イベントの配列（エラーのときは止まるまで）
 * @property {string[]} output        標準出力の行
 * @property {string[]} stderr        標準エラーの行（ほかのスレッドの捕まえられなかった例外の 1 行。0.1.3）
 * @property {{atIndex: number, level: 'log'|'error', text: string, eol: boolean}[]} consoleLogs  出力の断片（atIndex は出力したイベントの位置）
 * @property {{type: string|null, message: string|null, line: number|null, column: number|null}|null} error
 * @property {Object[]} races         データ競合の候補（見つけたイベントの位置 atIndex つき。0.1.3）
 */

/** データ競合の候補（評価器の記録）を、約束した形にする（Go の go-interpreter と同じ形。ADR-023 追記（ライブラリ）） */
const raceJSON = (r) => ({
  variable: r.name, write: !!r.write, loc: r.loc ?? null, flow: r.flow ?? null,
  prev: r.prev ? { write: !!r.prev.write, loc: r.prev.loc ?? null, flow: r.prev.flow ?? null } : null,
});

/** 出力の断片を、標準出力（level 'log'）か標準エラー（'error'）の行にまとめる */
const linesOf = (logs, level) => joinConsoleLines(logs.filter(l => (l.level ?? 'log') === level)).map(l => l.text);

/**
 * Java のプログラム（1 つのファイル）を最後まで（またはエラーで止まるまで）実行し、トレースを返す。Java の誤りでは投げない。
 * @param {string} source 最初のクラスに public static void main(String[] args) があること
 * @param {{maxSteps?: number, stdin?: string, lang?: 'en'|'ja'}} [options]
 *   maxSteps：記録するイベントの数の上限（既定 100,000）。stdin：Scanner が読む文字列。
 *   lang：エラーメッセージの言語（既定 'en'。javac・JVM と同じ文面。'ja' は初学者向けの日本語の説明）
 * @returns {RunResult}
 */
export function run(source, { maxSteps = 100_000, stdin = '', lang = 'en' } = {}) {
  if (typeof source !== 'string') throw new TypeError('run(source): source must be a string');
  if (lang !== 'en' && lang !== 'ja') throw new TypeError("run(source, { lang }): lang must be 'en' or 'ja'");
  const result = (status, trace, consoleLogs, error, rt = null) => {
    const races = [];
    trace.forEach((ev, i) => { for (const x of ev.races ?? []) races.push({ ...raceJSON(x), atIndex: i }); });
    const r = { status, source, trace, output: linesOf(consoleLogs, 'log'), stderr: linesOf(consoleLogs, 'error'), consoleLogs, error, races };
    if (rt) runtimes.set(r, rt);   // repr(value, result) が使う（結果のオブジェクトからは見えない。ADR-017 決定 5）
    return r;
  };
  const err = (type, en, ja, loc) => ({ type, message: lang === 'en' ? en : ja, line: loc?.line ?? null, column: loc?.column ?? null });
  let r;
  try {
    r = runJava(source, { maxSteps, stdin });
  } catch (e) {
    // 実行の前に見つかった誤り（構文・静的な検査。実行の途中で見つかるコンパイルエラーも）。英語は誤りの欄から作る（ADR-017 決定 3）
    if (e instanceof JavaSyntaxError) {
      const body = e.message.replace(/^構文エラー（\d+行目）: /, '');
      return result('syntax-error', [], [], err('SyntaxError', e.javac ?? e.english ?? body, body, e));
    }
    if (e instanceof JavaCompileError) {
      const body = e.message.replace(/^コンパイルエラー（[\d?]+行目）: /, '');
      return result('syntax-error', [], [], err('CompileError', e.javac ?? body, body, e.loc));
    }
    if (!(e instanceof ExecutionError)) {
      return result('internal-error', [], [], { type: null, message: String(e?.message ?? e), line: null, column: null });
    }
    const cause = e.cause;
    const trace = e.partialTrace ?? [];
    const logs = e.partialConsoleLogs ?? [];
    if (cause instanceof RangeError && MAX_STEPS_MESSAGE.test(cause.message)) {
      return result('step-limit', trace, logs,
        err(null, `Execution stopped: exceeded the maximum of ${maxSteps.toLocaleString('en-US')} steps`, e.message, null), e.runtime);
    }
    if (cause?.threadError) {
      // デッドロック・shutdown() を忘れたプール：本物は止まったまま終わらない。学習者のプログラムの誤りとして runtime-error（ADR-023 追記（ライブラリ））
      const t = cause.threadError;
      return result('runtime-error', trace, logs, err(t.type, t.en, e.message, t.loc), e.runtime);
    }
    if (!cause?.javaClass) {
      return result('internal-error', trace, logs, { type: null, message: e.message, line: null, column: null }, e.runtime);
    }
    const ja = e.message.replace(/^実行時エラー(?:（\d+行目）)?: /, '');
    return result('runtime-error', trace, logs, err(cause.javaClass, cause.javaMessage ?? null, ja, cause.javaLoc), e.runtime);
  }
  return result('ok', r.trace, r.consoleLogs, null, r.runtime);
}

/**
 * run() の結果から、ステップ実行の道具を作る（エラーで止まったトレースでも作れる）。
 * 約束する操作：stepIn・stepOver・stepOut・stepBack・humanStep・humanStepBack・continue(breakpoints)・getCurrentEvent・
 * getVariables・getCallStack・getConsoleOutput・isDone、読むだけの cursor・trace（docs/library.md）
 * @param {RunResult} result
 */
export function createDebugger(result) {
  if (!result || !Array.isArray(result.trace)) throw new TypeError('createDebugger(result): pass the result of run()');
  return JavaDebugger.fromTrace(result.source, result.trace, null, result.consoleLogs ?? []);
}

/**
 * イベントの env に出てくる変数の、宣言の型（ADR-017 決定 6）。
 * フレームの型の表（varTypes）はメソッドの中で宣言する変数をすべて持つので、その時点の env にある名前だけに絞る
 */
function typesOf(ev, envs) {
  const frame = ev.callStack.at(-1);
  if (!frame) return {};
  const table = { ...(frame.globalTypes ?? {}), ...(frame.varTypes ?? {}) };
  const out = {};
  for (const s of envs) for (const k of Object.keys(s)) if (table[k] !== undefined && !(k in out)) out[k] = table[k];
  return out;
}

/**
 * トレース全体を JSON にできる形にする（学習ログに保存する用）。値は toJSON の形。
 * 同じイベントの中で同じ物を指す所は id と ref でそろえる（イベントをまたいだ同一性は書かない）
 * @param {Object[]} trace
 * @param {{env?: boolean, flows?: boolean}} [options] env：false で各イベントの変数（env）と型（types）を省く。
 *   flows：false で各イベントのスレッドの写し（flows）を省く（どちらも既定 true）
 * @returns {Object[]}
 */
export function traceToJSON(trace, { env = true, flows = true } = {}) {
  return trace.map((ev) => {
    // break・continue・return・yield の文の値は、評価器の中で使う印なので書かない（0.1.1）
    const hasValue = ev.phase === 'exit' && ev.value !== undefined && !isSignal(ev.value);
    const envs = env ? ev.env ?? [] : [];
    const flowList = flows && ev.flows ? ev.flows : [];
    const encode = createEncoder([...envs.flatMap(s => Object.values(s)), ...ev.callStack.flatMap(f => f.args ?? []),
      ...flowList.flatMap(f => (f.callStack ?? []).flatMap(c => c.args ?? [])), ...(hasValue ? [ev.value] : [])]);
    const frame = (f) => ({ name: f.name, loc: f.loc ?? null, callId: f.callId ?? null, args: (f.args ?? []).map(encode) });
    const out = {
      phase: ev.phase,
      nodeType: ev.nodeType,
      loc: ev.loc,
      end: ev.end ?? null,
      depth: ev.depth,
      callDepth: ev.callDepth,
      callStack: ev.callStack.map(frame),
      matchIdx: ev.matchIdx,
    };
    if (env) {
      out.env = envs.map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, encode(v)])));
      out.types = typesOf(ev, envs);
    }
    if (hasValue) out.value = encode(ev.value);
    if (ev.flow != null) out.flow = ev.flow;
    // スレッド（2 つ目のスレッドを start() してからのイベント。Go の flows と同じ形。ADR-023 追記（ライブラリ））
    if (flowList.length) {
      out.flows = flowList.map(f => ({
        id: f.id, name: f.name, kind: f.kind, state: f.state, wait: f.wait ?? null, createdAt: f.createdAt ?? null,
        loc: f.loc ?? null, callStack: f.callStack ? f.callStack.map(frame) : null,
      }));
    }
    if (ev.races) out.races = ev.races.map(raceJSON);
    return out;
  });
}
