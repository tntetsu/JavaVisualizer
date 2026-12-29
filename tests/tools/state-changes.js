/**
 * state-changes.js — JavaDebugger のトレースから、変数の状態の変化の列を作る（tests/line-state.test.js が使う）
 *
 * 本物の Java 側（tests/tools/TraceStates.java）と同じ時点・同じ書き方にする。
 */
import { isArray, isList, isSet, isMap, isEntry, isLambda, isObject, isBigInteger, isTime, isString, isChar, isDouble, doubleToString, quoteString } from '../../src/engine/values.js';
import { isStringBuilder } from '../../src/engine/collections.js';
import { isThrowable, ObjectClass, AtomicIntegerClass, ThreadClass, ExecutorServiceClass, FutureClass, CountDownLatchClass, ReentrantLockClass } from '../../src/engine/objects.js';
import { isBuiltin } from '../../src/engine/builtins.js';

/** Java の Collections.sort と同じ並べ方（UTF-16 の符号の順） */
const sortJava = (xs) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** TraceStates.java の repr と同じ書き方 */
export function srepr(v, depth = 0) {
  if (v === null || v === undefined) return 'null';
  if (isString(v)) return quoteString(v.s);
  if (isChar(v)) return `'${String.fromCharCode(v.code)}'`;
  if (isDouble(v)) return doubleToString(v.v);
  if (v.javaClass) return String(v);   // getClass() の値：class Main$Dog（ADR-029）
  if (isBuiltin(v)) return `<${v.name}>`;
  if (isLambda(v)) return '<lambda>';   // ラムダ式・メソッド参照の値（ADR-010）
  // ストリーム・Optional（ADR-011）
  if (v.__type__ === 'JStream') return '<stream>';
  if (v.__type__ === 'JIterator') return '<Iterator>';   // 本物の内部のクラス（HashMap$KeyIterator など）はそろえない
  if (v.__type__ === 'JOptional') return v.present ? `${v.kind}[${srepr(v.value, depth + 1)}]` : `${v.kind}.empty`;   // Scanner など（TraceStates.java と同じく型名だけ）
  if (isStringBuilder(v)) return `StringBuilder(${quoteString(v.fields.value.s)})`;
  // マップ・集合・Map.Entry（ADR-009）。Map.of・Set.of は本物の順序が実行ごとに変わるので、文字列の順に並べる
  if (isMap(v)) {
    if (depth >= 3) return '{…}';
    const items = v.entries.map(e => `${srepr(e.key, depth + 1)}=${srepr(e.value, depth + 1)}`);
    return `{${(v.kind === 'Map' ? sortJava(items) : items).join(', ')}}`;
  }
  if (isSet(v)) {
    if (depth >= 3) return '[…]';
    const items = v.map(x => srepr(x, depth + 1));
    return `[${(v.__jset === 'Set' && !v.__jview ? sortJava(items) : items).join(', ')}]`;
  }
  if (isEntry(v)) return depth >= 3 ? '…=…' : `${srepr(v.key, depth + 1)}=${srepr(v.value, depth + 1)}`;
  if (isList(v)) return depth >= 3 ? '[…]' : `[${v.map(x => srepr(x, depth + 1)).join(', ')}]`;
  if (isArray(v)) return depth >= 3 ? '[…]' : `[${v.map(x => srepr(x, depth + 1)).join(', ')}]`;
  if (isBigInteger(v)) return String(v);   // ADR-037
  if (isTime(v)) return v.kind === 'DateTimeFormatter' ? '<DateTimeFormatter>' : v.text;   // ADR-038
  if (isObject(v)) {
    // 入れ子のクラスは、JDI と同じく Main$Point と書く（例外も Main$BankException）
    const cn = v.cls.local ? v.cls.binaryName : v.cls.outer ? v.cls.qualifiedName.replace(/\./g, '$') : v.cls.name;
    if (isThrowable(v)) return `<${cn}>`;
    // Thread は <Thread>、AtomicInteger は AtomicInteger(5)（TraceStates.java と同じ。ADR-023）
    if (v.cls === ThreadClass) return '<Thread>';
    if (v.cls === ObjectClass) return '<Object>';   // new Object()（鍵に使う。JDI は JDK のクラスを型名だけで書く）
    if (v.cls === AtomicIntegerClass) return `AtomicInteger(${srepr(v.fields.value, depth)})`;
    // 段階 2（TraceStates.java と同じ）：プール・Future・ReentrantLock は型名だけ、CountDownLatch は数
    if (v.cls === ExecutorServiceClass) return '<ExecutorService>';
    if (v.cls === FutureClass) return '<Future>';
    if (v.cls === ReentrantLockClass) return '<ReentrantLock>';
    if (v.cls === CountDownLatchClass) return `CountDownLatch(${srepr(v.fields.count, depth)})`;
    if (v.__enum) return `${v.cls.name}.${v.__enum.name}`;
    if (depth >= 3) return `${cn}{…}`;
    const keys = Object.keys(v.fields).sort();
    return `${cn}{${keys.map(k => `${k}=${srepr(v.fields[k], depth + 1)}`).join(', ')}}`;
  }
  return String(v);
}

/**
 * JavaDebugger のトレースから、変数の状態の変化の列を作る。
 * スレッド（ADR-023）：前後のイベントは同じスレッドのもので見る。main 以外のスレッドの変化は「スレッド名|…」と書く（TraceStates.java と同じ）
 */
export function stateChanges(trace) {
  // 同じスレッド（流れ）の次のイベント・前のイベント。スレッドを使わないトレースは、隣のイベント。
  // 最初のスレッドを start() する前のイベントには流れの印がないが、main（流れの番号 1）のもの
  // （0 と数えると、start() の直前の main のイベントを「フレームを出る時点」と取り違える。ADR-023 段階 2 で見つけた）
  const flowOf = (ev) => ev.flow ?? 1;
  const nextSame = new Array(trace.length).fill(undefined);
  const prevSame = new Array(trace.length).fill(undefined);
  {
    const last = new Map();
    for (let i = 0; i < trace.length; i++) {
      const f = flowOf(trace[i]);
      if (last.has(f)) { nextSame[last.get(f)] = trace[i]; prevSame[i] = trace[last.get(f)]; }
      last.set(f, i);
    }
  }
  const changes = [];
  const prev = new Map();      // callId → 前回のスナップショット
  const lastLine = new Map();  // callId → 直前のイベントの行
  const returnedTo = new Set(); // 呼んだ先から戻ってきて、まだ記録していないフレームの callId
  const returnVars = new Map();  // callId → 最後に return を実行した所の変数
  const bodyAt = new Map();     // callId → メソッドの本体のイベントの深さ（finally の中のブロックの終わりと見分ける）
  for (let i = 0; i < trace.length; i++) {
    const ev = trace[i];
    if (ev.callDepth === 0) continue;   // メソッドの外（static フィールドの初期化）
    if (ev.callStack[ev.callStack.length - 1].name === 'lambda') continue;   // ラムダ式の本体は比べない（TraceStates.java と同じ。ADR-010）
    if (ev.callStack[ev.callStack.length - 1].name === 'static { }') continue;   // static の初期化ブロック（本物の <clinit> も比べない。ADR-035）
    const key = ev.callStack[ev.callStack.length - 1].callId;
    const next = nextSame[i];
    const first = !prev.has(key);
    // フレームを出る時点（JDI の MethodExit）。例外で抜けるとき（最後のイベントがメソッドの本体の終わりでない）は、
    // 本物の道具も抜ける時点の状態を取らない（行が変わらないまま抜けるので、1 行に書いたメソッドの途中の変数は見えない）
    if (first) bodyAt.set(key, ev.depth);   // フレームの最初のイベントはメソッドの本体（の深さ）
    const normalEnd = ev.phase === 'exit' && ((ev.nodeType === 'BlockStatement' && ev.depth === bodyAt.get(key)) || ev.nodeType === 'LambdaBody');
    const leaving = !next || (next.callDepth < ev.callDepth && normalEnd);
    // 行は enter のイベントで追う（exit のイベントの位置はノードの始まりで、実行している場所ではない）
    const newLine = ev.phase === 'enter' && lastLine.get(key) !== ev.loc.line;
    if (ev.phase === 'enter') lastLine.set(key, ev.loc.line);
    // 呼んだ先（ラムダ式など）から戻った最初のイベント：JDI も、戻った所（行の途中）で止まる。
    // ただし forEach などの組み込みのメソッドの中（LambdaCall）に戻ったときは、本物は JDK の中なので止まらない
    if (prevSame[i] && prevSame[i].callDepth > ev.callDepth) returnedTo.add(key);
    const returned = returnedTo.has(key) && ev.nodeType !== 'LambdaCall';
    if (returned) returnedTo.delete(key);
    if (ev.phase === 'exit' && ev.nodeType === 'ReturnStatement') returnVars.set(key, ev.frameEnvs[ev.frameEnvs.length - 1]);
    if (!(first || leaving || newLine || returned)) continue;
    // フレームを出る時点は、JDI の MethodExit と同じく return を実行した所の変数（ブロックの中の変数も見える。ADR-020）
    const vars = (leaving && returnVars.get(key)) || (ev.frameEnvs[ev.frameEnvs.length - 1] ?? {});
    const cur = {};
    // 匿名クラスがとらえた変数は、本物では合成のフィールド（val$x）で、ローカル変数ではない（ADR-028）
    const captured = ev.callStack[ev.callStack.length - 1].captured ?? [];
    for (const [k, v] of Object.entries(vars)) if (k !== 'this' && !captured.includes(k)) cur[k] = srepr(v);
    const old = prev.get(key) ?? {};
    // 総称メソッド・総称クラスのフレームの名前（<Integer>max・Box<String>）は、JDI と同じくメソッドの名前だけ（ADR-015）
    const fname = ev.callStack[ev.callStack.length - 1].name.replace(/^<.*?>(?=\w)/, '').replace(/<.*>$/, '')
      .replace(/^\w+\$(?=\d+$)/, '');   // new ArrayList<>() {{ … }} のフレーム（Main$1）は、JDI の側では 1（ADR-036）
    const tname = ev.flows?.find(f => f.id === ev.flow)?.name;
    const who = tname && tname !== 'main' ? `${tname}|` : '';
    for (const k of Object.keys(cur).sort()) if (old[k] !== cur[k]) changes.push(`${who}${fname}:${k}=${cur[k]}`);
    prev.set(key, cur);
  }
  return changes;
}

