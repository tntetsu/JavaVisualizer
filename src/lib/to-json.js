/**
 * to-json.js — トレースの値を、JSON にできる決まった形にする（ADR-017 決定 4・5）
 *
 * トレースの値はエンジンの内部の表現（long は BigInt、double は JDouble、String は JString など。ADR-002）のままで、それは約束しない。
 * 利用者は toJSON・repr・typeName を通して値を読む。ここで作る形は約束する（変えたら MINOR を上げる）。
 *
 * - toJSON は利用者のコードを呼ばない（オブジェクトはフィールドだけを書く）
 * - repr は、実行の結果（result）を渡すと、利用者の toString() をその実行の状態（実行の終わりの static フィールド）で呼ぶ。
 *   実行の記録器・入力から切り離し（使い捨ての記録器。ステップ数に上限あり）、トレースを変えない。
 *   result を渡さないときは、利用者のコードを呼ばずに作れる表示だけ（toString() を持つオブジェクトは Node@?）
 * - Object.toString() の @ の後のハッシュの数は、いつも ? にする。トレースの値は実行中の物の複製なので、
 *   実行中に println で出した数と同じ数を作れない（違う数を出すと、同じ物が違う物に見える）
 */
import { JDouble, JChar, JString, typeName as engineTypeName, isArray, isList, isSet, isMap, isEntry, isLambda } from '../engine/values.js';
import { isClass, isJObject, isThrowable, isEnumConstant, throwableMessage, findMethods } from '../engine/objects.js';
import { isStringBuilder } from '../engine/collections.js';
import { isStream, isOptional, isCollector } from '../engine/streams.js';
import { isBigInteger } from '../engine/bigint.js';
import { isTime } from '../engine/time.js';
import { isIterator } from '../engine/iterators.js';
import { createRecorder, stringOf } from '../engine/interpreter.js';
import { isBuiltin } from '../engine/builtins.js';

/** 利用者の toString() を、使い捨ての記録器の上で呼ぶときのステップ数の上限 */
const DETACHED_MAX_STEPS = 10_000;

/** run() の結果 → その実行の状態（rt）。java-interpreter.js が結びつける（結果のオブジェクトからは見えない） */
export const runtimes = new WeakMap();

/** ハッシュの数を求めさせない表（どの物も NaN。表示のあとで @NaN を @? に直す） */
const NO_HASHES = { has: () => true, get: () => NaN, set: () => {} };
const hashMarks = (s) => s.replace(/@NaN\b/g, '@?');

/** クラスの名前（入れ子のクラスは Main$Node。本物の getClass().getName() と同じ） */
const className = (cls) => cls.binaryName;

/** 利用者の toString() を持つか */
const hasUserToString = (o) => isJObject(o) && !isStringBuilder(o)
  && findMethods(o.cls, 'toString').some(m => m.paramTypes.length === 0 && !m.static);

/** 利用者のコードを呼ばずに作る表示（result を渡さないとき・toString() が失敗したとき） */
function plainRepr(value) {
  const fake = { hashes: NO_HASHES, nextHash: 0 };
  fake.bctx = { str: (x) => plain(x) };
  const plain = (v) => (hasUserToString(v) ? `${className(v.cls)}@NaN` : stringOf(v, fake));
  return hashMarks(plain(value));
}

/**
 * Java の String.valueOf(value)（println と同じ文字列）。result を渡すと、利用者の toString() を呼ぶ。
 * toString() が例外を投げた・終わらないときは、利用者のコードを呼ばない表示にする
 * @param {*} value トレースの値
 * @param {object} [result] その値を取り出した run() の結果
 * @returns {string}
 */
export function repr(value, result) {
  const rt = result ? runtimes.get(result) : null;
  if (!rt) return plainRepr(value);
  const saved = { recorder: rt.recorder, input: rt.input, hashes: rt.hashes };
  rt.recorder = createRecorder(DETACHED_MAX_STEPS);
  rt.input = { text: '', pos: 0 };
  rt.hashes = NO_HASHES;
  try {
    return hashMarks(stringOf(value, rt));
  } catch {
    return plainRepr(value);
  } finally {
    Object.assign(rt, saved);
  }
}

/**
 * 実行時の値の型の名前（int・long・double・char・boolean・String・int[]・ArrayList<Integer>・Node・null）。
 * 包みの型（Integer）は、中のプリミティブの名前になる（エンジンは箱を作らない。ADR-007）
 * @param {*} value
 * @returns {string}
 */
export function typeName(value) {
  if (value === undefined) return 'null';
  if (isList(value)) return value.__jlistElem ? `${value.__jlist}<${value.__jlistElem}>` : value.__jlist;   // List.of は List
  if (isOptional(value) || isStream(value) || isIterator(value)) return value.kind;
  if (isCollector(value)) return 'Collector';
  return engineTypeName(value);
}

const doubleJSON = (x) => (Number.isNaN(x) ? 'NaN' : x === Infinity ? 'Infinity' : x === -Infinity ? '-Infinity' : x);

/** 2 か所から指されたら id・ref を付ける物（中身が変わりうる物と、同一性に意味がある String） */
const hasIdentity = (v) => v instanceof JString || isArray(v) || isList(v) || isSet(v) || isMap(v)
  || (isJObject(v) && !isEnumConstant(v));

/** 中の値 */
function children(v) {
  if (isArray(v) || isList(v) || isSet(v)) return [...v];
  if (isMap(v)) return v.entries.flatMap(e => [e.key, e.value]);
  if (isEntry(v)) return [v.key, v.value];
  if (isOptional(v)) return v.present ? [v.value] : [];
  if (isJObject(v) && !isStringBuilder(v) && !isEnumConstant(v)) return Object.values(v.fields);
  return [];
}

/**
 * 複数の値を、同じ物の番号をそろえて JSON の形にする道具を作る。
 * 2 か所以上から指される（循環を含む）物には、初めの所に id を付け、2 回目からは { type: 'ref', id } にする
 * @param {*[]} roots この道具で書くすべての値（同じ物を数えるため、先に渡す）
 */
export function createEncoder(roots) {
  const seen = new Map();   // 物 → 出会った回数
  const count = (v) => {
    if (v === null || typeof v !== 'object') return;
    if (hasIdentity(v)) {
      const n = (seen.get(v) ?? 0) + 1;
      seen.set(v, n);
      if (n > 1) return;
    }
    for (const c of children(v)) count(c);
  };
  for (const r of roots) count(r);
  const ids = new Map();
  const done = new Set();
  const encode = (v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean' || typeof v === 'number') return v;   // int・short・byte・boolean（包みの型も）
    if (typeof v === 'bigint') return { type: 'long', value: String(v) };
    if (v instanceof JDouble) return { type: 'double', value: doubleJSON(v.v) };
    if (isBigInteger(v)) return { type: 'BigInteger', value: String(v) };   // ADR-037
    if (isTime(v)) return { type: v.kind, value: v.text };   // ADR-038
    if (v instanceof JChar) return { type: 'char', value: String.fromCharCode(v.code) };
    if (hasIdentity(v)) {
      if (done.has(v)) return { type: 'ref', id: ids.get(v) };
      done.add(v);
      if (!(seen.get(v) > 1)) return body(v);
      const id = ids.size + 1;
      ids.set(v, id);   // 中を書く前に番号を決める（循環で自分を指す所が ref になる）
      const { type, ...rest } = body(v);
      return { type, id, ...rest };
    }
    return body(v);
  };
  const body = (v) => {
    if (v instanceof JString) return { type: 'String', value: v.s };
    if (isArray(v)) return { type: 'array', elemType: v.__jelem, items: v.map(encode) };
    if (isList(v)) return { type: 'list', class: v.__jlist, items: v.map(encode) };
    if (isSet(v)) return { type: 'set', class: v.__jset, items: v.map(encode) };
    if (isMap(v)) return { type: 'map', class: v.kind, entries: v.entries.map(e => [encode(e.key), encode(e.value)]) };
    if (isEntry(v)) return { type: 'entry', key: encode(v.key), value: encode(v.value) };
    if (isOptional(v)) return v.present ? { type: v.kind, value: encode(v.value) } : { type: v.kind };
    if (isStringBuilder(v)) return { type: 'StringBuilder', value: v.fields.value.s };
    if (isEnumConstant(v)) return { type: 'enum', class: className(v.cls), name: v.__enum.name };
    if (isThrowable(v)) {
      const attrs = Object.entries(v.fields).filter(([k]) => k !== 'message').map(([k, x]) => [k, encode(x)]);
      return { type: 'exception', class: className(v.cls), message: throwableMessage(v), attrs: Object.fromEntries(attrs) };
    }
    if (isJObject(v)) return { type: 'object', class: className(v.cls), attrs: Object.fromEntries(Object.entries(v.fields).map(([k, x]) => [k, encode(x)])) };
    if (isLambda(v)) return { type: 'lambda', name: v.name };
    if (isStream(v)) return { type: 'stream', class: v.kind };
    if (isIterator(v)) return { type: 'iterator', class: v.kind };
    if (isCollector(v)) return { type: 'collector', kind: v.kind };
    if (isClass(v)) return { type: 'class', name: v.name };
    // 呼び出すメソッド（メソッドの呼び出しの callee の値）：自作のメソッドと組み込みのメソッド。名前だけを書く（0.1.1。前は JS のソースが出ていた）
    if (v.__type__ === 'JSFunction' || typeof v === 'function') return { type: 'method', name: v.name || null };
    if (v?.javaClass) return { type: 'builtin', name: 'Class', class: v.javaClass };   // getClass() の値（ADR-029）
    if (isBuiltin(v)) return { type: 'builtin', name: v.name };   // Scanner の値
    return { type: typeof v === 'object' ? 'unknown' : typeof v, repr: plainRepr(v) };
  };
  return encode;
}

/**
 * トレースの値を、JSON にできる決まった形にする（docs/library.md の「値の JSON の形」）。利用者のコードを呼ばない
 * @param {*} value
 */
export const toJSON = (value) => createEncoder([value])(value);
