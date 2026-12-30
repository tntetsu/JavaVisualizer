/**
 * collections.js — ArrayList・List.of・Collections・StringBuilder・ラッパー型のメソッド（Phase 5。ADR-007）
 *
 * | Java | 表現 |
 * |---|---|
 * | ArrayList・List.of | JS の配列＋列挙されない印 __jlist（'ArrayList' か、変更できない 'List'）。配列のビューがそのまま使える |
 * | StringBuilder | 組み込みのクラスのインスタンス（fields.value に今の文字列の String） |
 * | Integer・Double など | 中身のプリミティブの値そのもの（Integer は JS の number）。== は値で比べる（本物は -128〜127 の外では別のオブジェクト） |
 *
 * メソッドは (receiver, name, args, ctx, argTypes) を受け取り、見つからなければ undefined を返す。
 * ctx.str(v) は String.valueOf、ctx.equals(a, b) は Java の equals（ユーザーの equals を呼ぶ）。
 * argTypes は静的な検査が付けた引数の型（remove(int) と remove(Object) の区別に使う）。
 */
import {
  JavaError, makeString, makeChar, makeDouble, makeList, isList, isString, isChar, isDouble, isInt, isLong, isBool, num, varargs, isCharArray, charsText,
} from './values.js';
import { JClass, ObjectClass, makeObject } from './objects.js';
import { isBigInteger, bigCompare } from './bigint.js';
import { isTime, timeCompare } from './time.js';
import { JBuiltin, createRandom } from './builtins.js';

const S = (s) => makeString(s);
const oob = (i, n) => new JavaError('IndexOutOfBoundsException', `Index ${i} out of bounds for length ${n}`);
const unsupported = () => new JavaError('UnsupportedOperationException', null);

// ── 比較（Collections.sort・max・min） ──────────────────────────────────────────

/** 自然な順序（Comparable）での比較。数・文字・文字列だけ（ほかは ClassCastException） */
export function naturalCompare(a, b, ctx) {
  if (a === null || b === null) throw new JavaError('NullPointerException', null);
  // 自作のクラス（Comparable）・enum は ctx.compareTo（ユーザーの compareTo を呼ぶ。ADR-008）
  if (a && typeof a === 'object' && a.__type__ === 'JObject' && ctx?.compareTo) return ctx.compareTo(a, b);
  if (isString(a) && isString(b)) {
    const n = Math.min(a.s.length, b.s.length);
    for (let i = 0; i < n; i++) if (a.s.charCodeAt(i) !== b.s.charCodeAt(i)) return a.s.charCodeAt(i) - b.s.charCodeAt(i);
    return a.s.length - b.s.length;
  }
  if (isBigInteger(a) && isBigInteger(b)) return bigCompare(a, b);   // ADR-037
  if (isTime(a) && isTime(b) && timeCompare(a, b) !== undefined) return timeCompare(a, b);   // ADR-038
  if (isBool(a) && isBool(b)) return (a ? 1 : 0) - (b ? 1 : 0);
  if (isLong(a) && isLong(b)) return a < b ? -1 : a > b ? 1 : 0;
  if ((isInt(a) || isDouble(a) || isChar(a)) && (isInt(b) || isDouble(b) || isChar(b))) {
    const x = num(a), y = num(b);
    if (x < y) return -1;
    if (x > y) return 1;
    // Double.compare と同じ：NaN は最後、-0.0 は 0.0 より前
    return x === y ? (!isDouble(a) || Object.is(x, y) ? 0 : Object.is(x, -0) ? -1 : 1) : (Number.isNaN(x) ? 1 : 0) - (Number.isNaN(y) ? 1 : 0);
  }
  throw new JavaError('ClassCastException', 'class cannot be cast to class java.lang.Comparable');
}

/** 安定なソート（Java の List.sort・Collections.sort はマージソートで安定） */
function sortInPlace(list, cmp) {
  const sorted = list.map((v, i) => [v, i]).sort((p, q) => cmp(p[0], q[0]) || p[1] - q[1]).map(p => p[0]);
  sorted.forEach((v, i) => { list[i] = v; });
}

/** リストの toString（[1, 2, 3]） */
export const listString = (list, ctx) => `[${list.map(x => (x === list ? '(this Collection)' : ctx.str(x))).join(', ')}]`;

// ── ArrayList・List.of ────────────────────────────────────────────────────────

const INDEX_TYPES = new Set(['int', 'short', 'byte', 'char']);
/** List でない種類（ArrayDeque・PriorityQueue。List.equals の相手にならない。ADR-019） */
const NON_LIST = new Set(['ArrayDeque', 'PriorityQueue']);
/** 変えられないリスト（List.of・toList()・マップの values()） */
const FIXED = new Set(['List', 'Collection']);

/** void のメソッドの戻り値の印（undefined は「メソッドが見つからない」に使う。評価器が undefined に直す） */
export const VOID_LIST = Symbol.for('java.void');
const nn = (f) => { if (f === null || f === undefined) throw new JavaError('NullPointerException', null); };

/** 比べ方 c（ラムダ式・Comparator。null なら自然な順序）で比べる */
export function cmpWith(c, a, b, ctx) {
  if (c === null || c === undefined) return naturalCompare(a, b, ctx);
  const r = ctx.call(c, [a, b], 'compare');
  return typeof r === 'bigint' ? Number(r) : num(r);
}

/**
 * Arrays.asList のリストの、大きさを変えるメソッド（ADR-024）。本物の AbstractList と同じく、
 * add・addAll（足すものがあるとき）・clear（中身があるとき）・remove(int) は UnsupportedOperationException、
 * remove(値)・removeIf は、消すものが見つかったときだけ UnsupportedOperationException: remove（なければ false）。
 * ほかのメソッド（get・set・sort・replaceAll など）は undefined を返し、ふつうのリストと同じに扱う
 */
function asListMethod(list, name, args, ctx, argTypes) {
  const uoe = (msg = null) => new JavaError('UnsupportedOperationException', msg);
  const a0 = args[0];
  switch (name) {
    case 'add': throw uoe();
    case 'addAll': if ((args.length === 1 ? a0 : args[1]).length > 0) throw uoe(); return false;
    case 'clear': if (list.length > 0) throw uoe(); return VOID_LIST;
    case 'remove': {
      const byIndex = argTypes[0] ? INDEX_TYPES.has(argTypes[0]) : isInt(a0);
      if (byIndex) throw uoe();
      if (list.some(x => ctx.equals(a0, x))) throw uoe('remove');
      return false;
    }
    case 'removeIf':
      nn(a0);
      for (const x of [...list]) if (ctx.call(a0, [x], 'test')) throw uoe('remove');
      return false;
  }
  return undefined;
}

export function callListMethod(list, name, args, ctx, argTypes = []) {
  if (list.__jlist === 'Arrays.asList') {
    const r = asListMethod(list, name, args, ctx, argTypes);
    if (r !== undefined) return r;
  }
  const mutable = !FIXED.has(list.__jlist);   // List.of・values() は変えられない（LinkedList・Stack は変えられる。ADR-019）
  const need = () => { if (!mutable) throw unsupported(); };
  const checkIndex = (i) => { if (i < 0 || i >= list.length) throw oob(i, list.length); };
  const indexOf = (o) => list.findIndex(x => ctx.equals(o, x));
  // 位置の引数に char を渡すと、文字コードの int になる（get・set・位置つきの add／addAll・位置で消す remove。台帳 XR-082）
  const byPos = name === 'get' || name === 'set' || ((name === 'add' || name === 'addAll') && args.length === 2) || (name === 'remove' && argTypes[0] === 'char');
  const a0 = byPos && isChar(args[0]) ? args[0].code : args[0];
  switch (name) {
    case 'size': return list.length;
    case 'isEmpty': return list.length === 0;
    case 'get': checkIndex(a0); return list[a0];
    case 'set': { need(); checkIndex(a0); const old = list[a0]; list[a0] = args[1]; return old; }
    case 'add':
      need();
      if (args.length === 1) { list.push(a0); return true; }
      if (a0 < 0 || a0 > list.length) throw new JavaError('IndexOutOfBoundsException', `Index: ${a0}, Size: ${list.length}`);
      list.splice(a0, 0, args[1]);
      return undefined;
    case 'addAll': {
      need();
      if (args.length === 1) { list.push(...a0); return a0.length > 0; }
      // addAll(位置, コレクション)：本物の ArrayList.rangeCheckForAdd と同じ文面
      if (a0 < 0 || a0 > list.length) throw new JavaError('IndexOutOfBoundsException', `Index: ${a0}, Size: ${list.length}`);
      const xs = [...args[1]];
      list.splice(a0, 0, ...xs);
      return xs.length > 0;
    }
    case 'remove': {
      need();
      // remove(int) は位置で、remove(Object) は値で消す（引数の静的な型で決まる。型が分からなければ値の種類で）
      const byIndex = argTypes[0] ? INDEX_TYPES.has(argTypes[0]) : isInt(a0);
      if (byIndex) { checkIndex(a0); return list.splice(a0, 1)[0]; }
      const i = indexOf(a0);
      if (i < 0) return false;
      list.splice(i, 1);
      return true;
    }
    case 'contains': return indexOf(a0) >= 0;
    case 'indexOf': return indexOf(a0);
    case 'lastIndexOf': { for (let i = list.length - 1; i >= 0; i--) if (ctx.equals(a0, list[i])) return i; return -1; }
    case 'clear': need(); list.length = 0; return undefined;
    case 'sort': need(); sortInPlace(list, (x, y) => cmpWith(a0, x, y, ctx)); return undefined;
    // ラムダ式を受け取るメソッド（ADR-010）
    case 'forEach': { nn(a0); for (const x of [...list]) ctx.call(a0, [x], 'accept'); return VOID_LIST; }
    case 'removeIf': {
      need(); nn(a0);
      const keep = list.filter(x => !ctx.call(a0, [x], 'test'));
      const changed = keep.length !== list.length;
      list.length = 0;
      list.push(...keep);
      return changed;
    }
    case 'replaceAll': { need(); nn(a0); for (let i = 0; i < list.length; i++) list[i] = ctx.call(a0, [list[i]], 'apply'); return VOID_LIST; }
    case 'toString': return S(listString(list, ctx));
    case 'equals': return isList(a0) && !NON_LIST.has(a0.__jlist) && a0.length === list.length && list.every((x, i) => ctx.equals(x, a0[i]));
    case 'hashCode': return list.reduce((h, x) => (Math.imul(31, h) + ctx.hashCode(x)) | 0, 1);
  }
  return undefined;
}

/** List.of(…)・Collections の static メソッド */
export function createCollectionBuiltins() {
  return new Map([
    ['List', new JBuiltin('List', {
      of: (list) => {
        const args = varargs(list);
        if (args.some(x => x === null)) throw new JavaError('NullPointerException', null);
        return makeList(args, { kind: 'List' });
      },
    }, 'java.util')],
    ['Collections', new JBuiltin('Collections', {
      sort: ([list, c], ctx) => { if (FIXED.has(list.__jlist)) throw unsupported(); sortInPlace(list, (x, y) => cmpWith(c, x, y, ctx)); return undefined; },
      reverse: ([list]) => { if (FIXED.has(list.__jlist)) throw unsupported(); list.reverse(); return undefined; },
      // shuffle(list, rnd) は本物と同じ手順（後ろから swap(i - 1, rnd.nextInt(i))）なので、種を決めれば同じ並び。
      // shuffle(list) は種を決めない Random（ADR-022）
      shuffle: (args) => {
        const [list] = args;
        const rnd = args.length > 1 ? args[1] : createRandom();
        for (let i = list.length; i > 1; i--) {
          if (rnd === null) throw new JavaError('NullPointerException', 'Cannot invoke "java.util.random.RandomGenerator.nextInt(int)" because "rnd" is null');
          const j = rnd.members.nextInt([i]);
          if (FIXED.has(list.__jlist)) throw unsupported();
          [list[i - 1], list[j]] = [list[j], list[i - 1]];
        }
        return undefined;
      },
      swap: ([list, i, j]) => {
        if (i < 0 || i >= list.length) throw oob(i, list.length);
        if (j < 0 || j >= list.length) throw oob(j, list.length);
        [list[i], list[j]] = [list[j], list[i]];
        return undefined;
      },
      max: ([list, c], ctx) => {
        if (!list.length) throw new JavaError('NoSuchElementException', null);
        return list.reduce((m, x) => (cmpWith(c, x, m, ctx) > 0 ? x : m));
      },
      min: ([list, c], ctx) => {
        if (!list.length) throw new JavaError('NoSuchElementException', null);
        return list.reduce((m, x) => (cmpWith(c, x, m, ctx) < 0 ? x : m));
      },
      // Collections.reverseOrder()・reverseOrder(比べ方)（ADR-010）
      reverseOrder: ([c], ctx) => ctx.reverseOrder(c ?? null),
      frequency: ([list, o], ctx) => list.filter(x => ctx.equals(o, x)).length,
    }, 'java.util')],
  ]);
}

// ── StringBuilder ─────────────────────────────────────────────────────────────

export const StringBuilderClass = new JClass('StringBuilder', ObjectClass, { builtin: true, pkg: 'java.lang' });
export const isStringBuilder = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JObject' && v.cls === StringBuilderClass;

/** new StringBuilder()・new StringBuilder("abc")・new StringBuilder(16) */
export function makeStringBuilder(args, ctx) {
  const o = makeObject(StringBuilderClass);
  o.fields.value = S(args.length && !isInt(args[0]) && !isChar(args[0]) ? ctx.str(args[0]) : '');   // int・char は容量
  return o;
}

const sioobe = (msg) => new JavaError('StringIndexOutOfBoundsException', msg);

/** 文字（char）を 1 文字の文字列に、char[] を文字の並びに、ほかは String.valueOf に */
const piece = (v, ctx) => (isChar(v) ? String.fromCharCode(v.code) : isCharArray(v) ? charsText(v) : ctx.str(v));

export function callStringBuilderMethod(sb, name, args, ctx) {
  const s = sb.fields.value.s;
  const set = (t) => { sb.fields.value = S(t); return sb; };
  // 位置・長さの引数に char を渡すと、文字コードの int になる（台帳 XR-082）
  const a0 = name !== 'append' && isChar(args[0]) ? args[0].code : args[0];
  switch (name) {
    case 'append':
      if (args.length === 3 && isCharArray(a0)) {   // append(char[], 始まり, 個数)
        const off = num(args[1]), len = num(args[2]);
        if (off < 0 || len < 0 || off + len > a0.length) throw new JavaError('IndexOutOfBoundsException', `Range [${off}, ${off + len}) out of bounds for length ${a0.length}`);
        return set(s + charsText(a0.slice(off, off + len)));
      }
      return set(s + piece(a0, ctx));
    case 'insert':
      if (isCharArray(args[1]) && (a0 < 0 || a0 > s.length)) throw sioobe(`Range [${a0}, ${s.length}) out of bounds for length ${s.length}`);
      if (a0 < 0 || a0 > s.length) throw sioobe(`offset ${a0}, length ${s.length}`);
      return set(s.slice(0, a0) + piece(args[1], ctx) + s.slice(a0));
    case 'reverse': return set([...s].reverse().join(''));
    case 'toString': return S(s);
    case 'length': return s.length;
    case 'charAt':
      if (a0 < 0 || a0 >= s.length) throw sioobe(`index ${a0},length ${s.length}`);
      return makeChar(s.charCodeAt(a0));
    case 'setCharAt':
      if (a0 < 0 || a0 >= s.length) throw sioobe(`index ${a0},length ${s.length}`);
      set(s.slice(0, a0) + String.fromCharCode(args[1].code) + s.slice(a0 + 1));
      return undefined;
    case 'deleteCharAt':
      if (a0 < 0 || a0 >= s.length) throw sioobe(`index ${a0},length ${s.length}`);
      return set(s.slice(0, a0) + s.slice(a0 + 1));
    case 'delete': {
      const end = Math.min(num(args[1]), s.length);
      if (a0 < 0 || a0 > end) throw sioobe(`Range [${a0}, ${end}) out of bounds for length ${s.length}`);   // JDK 21 と同じ文面
      return set(s.slice(0, a0) + s.slice(end));
    }
    case 'indexOf': return s.indexOf(a0.s);
    case 'isEmpty': return s.length === 0;
    case 'setLength': {
      if (a0 < 0) throw sioobe(`String index out of range: ${a0}`);
      set(a0 <= s.length ? s.slice(0, a0) : s + '\0'.repeat(a0 - s.length));
      return undefined;
    }
  }
  return undefined;
}

// ── ラッパー型（Integer・Double・Character・Boolean・Long）のインスタンスのメソッド ──────────

/** 値の種類が同じで、値が等しいか（Integer.equals(Long) は false） */
function sameBoxed(a, b) {
  if (isInt(a)) return isInt(b) && a === b;
  if (isLong(a)) return isLong(b) && a === b;
  if (isDouble(a)) return isDouble(b) && Object.is(a.v, b.v);   // Double.equals：NaN は等しく、0.0 と -0.0 は違う
  if (isChar(a)) return isChar(b) && a.code === b.code;
  if (isBool(a)) return isBool(b) && a === b;
  return false;
}

export function callWrapperMethod(v, name, args, ctx) {
  const a0 = args[0];
  switch (name) {
    case 'equals': return sameBoxed(v, a0);
    case 'compareTo': return naturalCompare(v, a0, ctx);
    case 'intValue': return isLong(v) ? Number(BigInt.asIntN(32, v)) : isDouble(v) ? Math.trunc(v.v) | 0 : num(v);
    case 'longValue': return BigInt(Math.trunc(num(v)));
    case 'doubleValue': return makeDouble(num(v));
    case 'charValue': return v;
    case 'booleanValue': return v;
    case 'toString': return S(ctx.str(v));
    case 'hashCode': return ctx.hashCode(v);
  }
  return undefined;
}
