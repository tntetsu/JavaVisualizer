/**
 * values.js — Java の値の表現・表示・型の変換（ADR-002）
 *
 * | Java | 表現 |
 * |---|---|
 * | int・short・byte | JS の number（演算のたびに 32 ビットに切り詰める。short・byte は代入のときに切り詰める） |
 * | long | BigInt（64 ビットに切り詰める） |
 * | double | JDouble（{ v }。int と区別するための印付きの数。スナップショットでは参照を保持する＝不変） |
 * | char | JChar（{ code }。不変） |
 * | boolean | JS の boolean |
 * | String | JString（{ s }。不変。同一性を持つので == と equals の違いが出る。リテラルは実行ごとに共有＝intern） |
 * | 配列 | JS の配列＋列挙されない印 __jelem（要素の型の文字列。'int'・'int[]'・'String'） |
 * | クラスのインスタンス | { __type__: 'JObject', cls, fields: {…} }（objects.js） |
 * | BigInteger | JBigInteger（{ v: BigInt }。不変。同一性を持つ。ADR-037） |
 * | LocalDate・Duration など | JTime（{ kind, d, text }。不変。同一性を持つ。ADR-038） |
 * | null | JS の null |
 */
import { registerEnglish } from './messages-en.js';

export class JavaError extends Error {
  /**
   * エンジンの中で起きた、Java の例外になる誤り（ArithmeticException など）。評価器が Java の例外のオブジェクトに変える。
   * @param {string} cls 例外のクラスの名前（'ArithmeticException'）
   * @param {string|null} message Java の getMessage() の文面（本物の Java と同じ英語）
   * @param {object} [loc]
   */
  constructor(cls, message, loc) {
    super(message ?? cls);
    this.name = 'JavaError';
    this.cls = cls;
    this.javaMessage = message;
    this.loc = loc;
  }
}

/** コンパイルエラー（静的な検査で見つけた誤り）。javac は本物の javac の文面 */
export class JavaCompileError extends Error {
  /**
   * @param {string} message 日本語の説明
   * @param {string|null} javac 本物の javac の文面（英語表示で使う。ADR-006）
   */
  constructor(message, loc, javac = null) {
    super(`コンパイルエラー（${loc?.line ?? '?'}行目）: ${message}`);
    registerEnglish(this.message, `Compile error (line ${loc?.line ?? '?'}): ${javac ?? message}`);
    this.name = 'CompileError';
    this.loc = loc;
    this.line = loc?.line;
    this.javac = javac;
  }
}

// ── 値の種類 ──────────────────────────────────────────────────────────────────

export class JDouble {
  constructor(v) { this.v = v; }
  toString() { return doubleToString(this.v); }
}
export class JChar {
  constructor(code) { this.code = code & 0xffff; }
  toString() { return String.fromCharCode(this.code); }
}
export class JString {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

/** java.math.BigInteger（不変。計算とメソッドは bigint.js。ADR-037） */
export class JBigInteger {
  constructor(v) { this.v = v; }
  toString() { return this.v.toString(); }
}
export const isBigInteger = (v) => v instanceof JBigInteger;

/** java.time の値（不変。計算とメソッドは time.js。ADR-038）。kind はクラスの名前、d は中身、text は toString()（DateTimeFormatter では書式） */
export class JTime {
  constructor(kind, d, text) { this.kind = kind; this.d = d; this.text = text; }
  toString() { return this.text; }
}
export const isTime = (v) => v instanceof JTime;

export const makeDouble = (v) => new JDouble(v);
export const makeChar = (c) => new JChar(c);
export const makeString = (s) => new JString(s);

export const isInt = (v) => typeof v === 'number';
export const isLong = (v) => typeof v === 'bigint';
export const isDouble = (v) => v instanceof JDouble;
export const isChar = (v) => v instanceof JChar;
export const isBool = (v) => typeof v === 'boolean';
export const isString = (v) => v instanceof JString;
/** Java の配列（ArrayList などのリストは含まない） */
export const isArray = (v) => Array.isArray(v) && v.__jlist === undefined && v.__jset === undefined;
/** ArrayList・List.of のリスト（JS の配列＋列挙されない印 __jlist。ADR-007） */
export const isList = (v) => Array.isArray(v) && v.__jlist !== undefined;
/** HashSet・TreeSet・LinkedHashSet・Set.of（JS の配列＋列挙されない印 __jset。中身は繰り返しの順。ADR-009） */
export const isSet = (v) => Array.isArray(v) && v.__jset !== undefined;
/** HashMap・TreeMap・LinkedHashMap・Map.of（{ __type__: 'JMap', kind, keyType, valType, entries }。ADR-009） */
export const isMap = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JMap';
/** Map.Entry（{ __type__: 'JEntry', key, value }。ADR-009） */
export const isEntry = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JEntry';
/** ラムダ式・メソッド参照の値（{ __type__: 'JLambda', name }。中身は列挙されない __fn。不変。ADR-010） */
export const isLambda = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JLambda';
export const isObject = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JObject';
/** 数値の型（char を含む。boolean は含まない） */
export const isNumeric = (v) => isInt(v) || isLong(v) || isDouble(v) || isChar(v);

/** JS の数値にする（表示・色分け・棒の長さ用） */
export function num(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof JDouble) return v.v;
  if (v instanceof JChar) return v.code;
  return NaN;
}

// ── 型 ────────────────────────────────────────────────────────────────────────

export const PRIMITIVES = new Set(['int', 'long', 'short', 'byte', 'double', 'float', 'char', 'boolean']);
export const isPrimitiveType = (t) => PRIMITIVES.has(t);
export const isArrayType = (t) => typeof t === 'string' && t.endsWith('[]');
export const elemTypeOf = (t) => t.slice(0, -2);

/** 型の既定値（フィールド・配列の要素） */
export function defaultValue(t) {
  switch (t) {
    case 'int': case 'short': case 'byte': return 0;
    case 'long': return 0n;
    case 'double': case 'float': return makeDouble(0);
    case 'char': return makeChar(0);
    case 'boolean': return false;
  }
  return null;
}

/** 実行時の値の型の名前（メッセージ用） */
export function typeName(v) {
  if (v === null) return 'null';
  if (isInt(v)) return 'int';
  if (isLong(v)) return 'long';
  if (isDouble(v)) return 'double';
  if (isChar(v)) return 'char';
  if (isBool(v)) return 'boolean';
  if (isString(v)) return 'String';
  // List.of・toList() の値も ArrayList と書いてきた（ADR-007）。LinkedList などは種類の名前（ADR-019）
  if (isList(v)) { const k = /^(List|Collection)$/.test(v.__jlist) ? 'ArrayList' : v.__jlist; return v.__jlistElem ? `${k}<${v.__jlistElem}>` : k; }
  if (isSet(v)) return v.__jsetElem ? `${v.__jset}<${v.__jsetElem}>` : v.__jset;
  if (isMap(v)) return v.keyType ? `${v.kind}<${v.keyType},${v.valType}>` : v.kind;
  if (isEntry(v)) return v.__jentryKind ?? 'Entry';   // AbstractMap.SimpleEntry は SimpleEntry（ADR-039）
  if (isLambda(v)) return 'lambda';
  if (isArray(v)) return `${v.__jelem}[]`;
  if (isObject(v)) return v.cls.name;
  if (isBigInteger(v)) return 'BigInteger';
  if (isTime(v)) return v.kind;
  return typeof v;
}

/** 可変長引数の並び：List.of(配列)・Set.of(配列)・Stream.of(配列) は、参照型の配列 1 つなら、その要素の並び（int[] などは 1 つの値。ADR-038 で直した） */
export const varargs = (args) => (args.length === 1 && isArray(args[0]) && !isPrimitiveType(args[0].__jelem) ? [...args[0]] : args);

/** char[] か（new String(char[])・append(char[]) は、文字を並べた文字列にする。台帳 XR-082） */
export const isCharArray = (v) => isArray(v) && v.__jelem === 'char';
/** char[] の文字を並べた JS の文字列 */
export const charsText = (a) => a.map(c => String.fromCharCode(c.code)).join('');
/** char[] の off から count 個（new String(t, off, count)・String.valueOf(t, off, count)。範囲の外は本物と同じ文面の例外） */
export function charsRange(a, off, count) {
  if (off < 0 || count < 0 || off + count > a.length) throw new JavaError('StringIndexOutOfBoundsException', `Range [${off}, ${off} + ${count}) out of bounds for length ${a.length}`);
  return charsText(a.slice(off, off + count));
}

/** 配列を作る（要素の型の印を付ける） */
export function makeArray(elemType, items) {
  const a = [...items];
  Object.defineProperty(a, '__jelem', { value: elemType, enumerable: false, writable: true });
  return a;
}

/**
 * リストを作る（ArrayList。ADR-007）。kind は 'ArrayList'（変更できる）か 'List'（List.of。変更できない）、
 * elemType は要素の型（'Integer'・'String'。分からなければ null）
 */
export function makeList(items, { kind = 'ArrayList', elemType = null } = {}) {
  const a = [...items];
  Object.defineProperty(a, '__jlist', { value: kind, enumerable: false, writable: true });
  Object.defineProperty(a, '__jlistElem', { value: elemType, enumerable: false, writable: true });
  return a;
}

/** 添字のキー（'0'・'12'） */
const isIndexKey = (k) => typeof k === 'string' && /^(0|[1-9]\d*)$/.test(k);

/**
 * Arrays.asList(配列) のリスト：配列をそのまま使うビュー（ADR-024）。要素の読み書き・長さは配列に通す。
 * 本物の Arrays$ArrayList と同じく、配列への代入はリストに見え、リストの set・sort は配列を変える。大きさは変えない
 * （add・remove は callListMethod が UnsupportedOperationException にする）。__jbacking は使っている配列
 */
export function makeAsList(backing) {
  const t = [];
  Object.defineProperty(t, '__jlist', { value: 'Arrays.asList', enumerable: false, writable: true });
  Object.defineProperty(t, '__jlistElem', { value: null, enumerable: false, writable: true });
  Object.defineProperty(t, '__jbacking', { value: backing, enumerable: false });
  return new Proxy(t, {
    get: (o, k, r) => (k === 'length' || isIndexKey(k) ? backing[k] : Reflect.get(o, k, r)),
    set: (o, k, v, r) => {
      if (isIndexKey(k)) { backing[k] = v; return true; }
      if (k === 'length') return v === backing.length;   // 大きさは変えない
      return Reflect.set(o, k, v, r);
    },
    has: (o, k) => (isIndexKey(k) ? Number(k) < backing.length : Reflect.has(o, k)),
    deleteProperty: (o, k) => (isIndexKey(k) ? false : Reflect.deleteProperty(o, k)),
    ownKeys: (o) => [...backing.keys()].map(String).concat(Reflect.ownKeys(o).filter(k => k !== 'length'), 'length'),
    getOwnPropertyDescriptor: (o, k) => (isIndexKey(k) && Number(k) < backing.length
      ? { value: backing[k], writable: true, enumerable: true, configurable: true }
      : Reflect.getOwnPropertyDescriptor(o, k)),
  });
}

/** スナップショットのクローン（配列の要素の型・リストの印を保つ。共通コアの createCloner に渡す） */
export function javaCloneHook(v, clone, seen) {
  // ラムダ式の値は不変なので、複製しない（とらえた変数・スコープを持つ）
  if (v && v.__type__ === 'JLambda') return v;
  // 匿名クラスのインスタンス（ADR-028）：外側のインスタンスと、とらえた変数の写しは、元の物と同じものを指す（画面には出さない。
  // ライブラリの repr が toString() を呼ぶときだけ使う）
  if (v && v.__type__ === 'JObject' && v.__inner !== undefined && v.__thread === undefined) {
    const c = { __type__: 'JObject', cls: v.cls, fields: {}, jtype: v.jtype };
    seen.set(v, c);
    Object.defineProperty(c, '__inner', { value: v.__inner, enumerable: false });
    for (const k of Object.keys(v.fields)) c.fields[k] = clone(v.fields[k]);
    return c;
  }
  // AbstractMap.SimpleEntry の組は、種類の印（列挙されない __jentryKind。画面の見出しに使う）を保って複製する（ADR-039）
  if (v && v.__type__ === 'JEntry' && v.__jentryKind !== undefined) {
    const c = { __type__: 'JEntry', key: undefined, value: undefined };
    seen.set(v, c);
    Object.defineProperty(c, '__jentryKind', { value: v.__jentryKind, enumerable: false });
    c.key = clone(v.key);
    c.value = clone(v.value);
    return c;
  }
  // enum の定数は、名前と序数の印（列挙されない __enum）を保って複製する（ADR-008）
  if (v && v.__type__ === 'JObject' && v.__enum !== undefined) {
    const c = { __type__: 'JObject', cls: v.cls, fields: {} };
    seen.set(v, c);
    Object.defineProperty(c, '__enum', { value: v.__enum, enumerable: false });
    for (const k of Object.keys(v.fields)) c.fields[k] = clone(v.fields[k]);
    return c;
  }
  // スレッド・プール・Future・CountDownLatch のオブジェクトは、列挙されない状態を、写した時点の値で持たせる（ADR-023）。
  // スレッドの名前（__threadName）は画面の見出し。ほかは toString（ライブラリの repr）が読む分だけ（0.1.3 の前は写さず、repr が落ちた）。
  // 写しは中身（フィールド）が前のイベントと同じなら使い回される（共通コアの SnapshotSharer）ので、フィールドと一緒に変わる状態だけを持たせる。
  // スレッドの番号と終わったか（toString のグループ）はフィールドと一緒に変わらないので持たせない（repr は Thread[#?,名前,5,main]）
  if (v && v.__type__ === 'JObject' && (v.__thread !== undefined || v.__pool !== undefined || v.__future !== undefined || v.__latch !== undefined)) {
    const c = { __type__: 'JObject', cls: v.cls, fields: {}, ...(v.jtype ? { jtype: v.jtype } : {}) };
    seen.set(v, c);
    if (v.__inner !== undefined) Object.defineProperty(c, '__inner', { value: v.__inner, enumerable: false });
    const hide = (k, x) => Object.defineProperty(c, k, { value: Object.freeze(x), enumerable: false });
    if (v.__thread !== undefined) {
      Object.defineProperty(c, '__threadName', { value: v.__thread.name, enumerable: false });
      hide('__thread', { name: v.__thread.name });
    }
    if (v.__pool !== undefined) {
      const p = v.__pool;
      hide('__pool', { single: p.single, terminated: p.terminated, shutdown: p.shutdown, completed: p.completed,
        workers: p.workers.map(w => ({ job: !!w.job })), tasks: { length: p.tasks.length } });
    }
    if (v.__future !== undefined) hide('__future', { state: v.__future.state, exc: v.__future.exc });
    if (v.__latch !== undefined) hide('__latch', { count: v.__latch.count });
    for (const k of Object.keys(v.fields)) c.fields[k] = clone(v.fields[k]);
    return c;
  }
  if (!Array.isArray(v) || (v.__jelem === undefined && v.__jlist === undefined && v.__jset === undefined)) return undefined;
  const c = [];
  seen.set(v, c);
  for (const x of v) c.push(clone(x));
  // Arrays.asList のリストは、使っている配列の写し（同じ写しの中では同じ物）を指す（ADR-024）
  if (v.__jbacking !== undefined) Object.defineProperty(c, '__jbacking', { value: clone(v.__jbacking), enumerable: false });
  if (v.__jelem !== undefined) Object.defineProperty(c, '__jelem', { value: v.__jelem, enumerable: false });
  if (v.__jlist !== undefined) {
    Object.defineProperty(c, '__jlist', { value: v.__jlist, enumerable: false });
    Object.defineProperty(c, '__jlistElem', { value: v.__jlistElem, enumerable: false });
  }
  if (v.__jset !== undefined) {
    Object.defineProperty(c, '__jset', { value: v.__jset, enumerable: false });
    Object.defineProperty(c, '__jsetElem', { value: v.__jsetElem, enumerable: false });
  }
  return c;
}

// ── 型の文字列（ジェネリクス・ラッパー型。ADR-007） ─────────────────────────────

/** ラッパー型 → プリミティブの型 */
export const BOXES = { Integer: 'int', Long: 'long', Double: 'double', Character: 'char', Boolean: 'boolean', Short: 'short', Byte: 'byte', Float: 'float' };
/** ラッパー型ならプリミティブの型に、そうでなければそのまま（int・Integer → int） */
export const unboxType = (t) => (t && BOXES[t]) || t;
/** プリミティブの型ならラッパー型に（int → Integer） */
export const boxType = (t) => Object.keys(BOXES).find(k => BOXES[k] === t) ?? t;
/** 型引数を除いた型の名前（ArrayList<Integer> → ArrayList） */
export const baseType = (t) => (typeof t === 'string' ? t.replace(/<.*>$/, '') : t);
/** 型引数の並び（Map<String,List<Integer>> → ['String', 'List<Integer>']。なければ []） */
export function typeArgs(t) {
  const m = typeof t === 'string' && t.match(/^[^<]*<(.*)>$/);
  if (!m || m[1] === '') return [];
  const out = [];
  let depth = 0, cur = '';
  for (const c of m[1]) {
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    if (c === '<') depth++;
    if (c === '>') depth--;
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

// ── 整数の切り詰め ────────────────────────────────────────────────────────────

export const toInt = (x) => x | 0;
export const toLong = (x) => BigInt.asIntN(64, x);

/** double → int（Java の (int) のキャスト：NaN は 0、範囲外は端の値、小数は 0 の方向に切り捨て） */
export function doubleToInt(d) {
  if (Number.isNaN(d)) return 0;
  if (d >= 2147483647) return 2147483647;
  if (d <= -2147483648) return -2147483648;
  return Math.trunc(d) | 0;
}
export function doubleToLong(d) {
  if (Number.isNaN(d)) return 0n;
  if (d >= 9223372036854775807) return 9223372036854775807n;
  if (d <= -9223372036854775808) return -9223372036854775808n;
  return BigInt(Math.trunc(d));
}

/**
 * 値をプリミティブの型 t に変換する（代入・引数・キャスト・複合代入の暗黙のキャスト）。
 * 代入で許されない変換（int x = 3.5 など）は静的な検査（check.js）で先に見つける前提で、ここでは変換だけをする。
 */
export function coerce(v, t) {
  if (v === null || v === undefined) return v;
  switch (t) {
    case 'int':
      if (isInt(v)) return v;
      if (isChar(v)) return v.code;
      if (isLong(v)) return Number(BigInt.asIntN(32, v));
      if (isDouble(v)) return doubleToInt(v.v);
      return v;
    case 'short': return isNumeric(v) ? (coerce(v, 'int') << 16) >> 16 : v;
    case 'byte': return isNumeric(v) ? (coerce(v, 'int') << 24) >> 24 : v;
    case 'long':
      if (isLong(v)) return v;
      if (isInt(v)) return BigInt(v);
      if (isChar(v)) return BigInt(v.code);
      if (isDouble(v)) return doubleToLong(v.v);
      return v;
    case 'double': case 'float':
      if (isDouble(v)) return v;
      if (isNumeric(v)) return makeDouble(num(v));
      return v;
    case 'char':
      if (isChar(v)) return v;
      if (isInt(v)) return makeChar(v);
      if (isLong(v)) return makeChar(Number(BigInt.asUintN(16, v)));
      if (isDouble(v)) return makeChar(doubleToInt(v.v));
      return v;
  }
  return v;
}

// ── 表示 ──────────────────────────────────────────────────────────────────────

/**
 * 正の有限の値を一意に表す最短の 10 進の桁（Java の Double.toString と同じ選び方）。
 * 値 = digits[0].digits[1..] × 10^exp。桁は JS の最短の桁（toExponential()）と同じだが、
 * 最短が 1 桁のときは、2 桁の候補も含めて元の値にいちばん近いものを選ぶ（Double.toString の仕様。4.9E-324）
 * @returns {{ digits: string, exp: number }}
 */
export function shortestDecimal(a) {
  let [mant, expS] = a.toExponential().split('e');
  if (mant.length === 1) {
    const two = a.toExponential(1);
    if (Number(two) === a) [mant, expS] = two.replace(/0e/, 'e').split('e');
  }
  return { digits: mant.replace('.', ''), exp: Number(expS) };
}

/**
 * Java の Double.toString と同じ書き方（JDK 19 以降：一意に戻せる最短の桁）。
 * 桁は JS の最短の桁と同じなので、指数表記にするかどうかと書き方だけを Java に合わせる：
 * 10^-3 以上 10^7 未満は小数で書き（1.0・0.001）、それ以外は 1.0E7・1.0E-4 の形。
 */
export function doubleToString(d) {
  if (Number.isNaN(d)) return 'NaN';
  if (d === Infinity) return 'Infinity';
  if (d === -Infinity) return '-Infinity';
  if (d === 0) return Object.is(d, -0) ? '-0.0' : '0.0';
  const sign = d < 0 ? '-' : '';
  const a = Math.abs(d);
  const { digits, exp } = shortestDecimal(a);
  if (a >= 1e-3 && a < 1e7) {
    if (exp >= 0) {
      const intPart = digits.slice(0, exp + 1).padEnd(exp + 1, '0');
      const frac = digits.slice(exp + 1) || '0';
      return `${sign}${intPart}.${frac}`;
    }
    return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`;
  }
  return `${sign}${digits[0]}.${digits.slice(1) || '0'}E${exp}`;
}

/**
 * String.valueOf と同じ文字列（文字列の連結・println）。オブジェクトの toString は評価器が呼ぶので、
 * ここではユーザー定義の toString を持たないものだけを扱う（objStr に任せる）。
 * @param {(o: object) => string} [objStr] オブジェクト・配列の文字列
 */
export function javaStr(v, objStr) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'boolean') return String(v);
  if (v instanceof JDouble) return doubleToString(v.v);
  if (v instanceof JChar) return String.fromCharCode(v.code);
  if (v instanceof JString) return v.s;
  if (objStr) return objStr(v);
  return String(v);
}

/** 文字列を Java のリテラルの形で書く（"abc"・'a'。ビューの表示用） */
export function quoteString(s) {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r') + '"';
}
export function quoteChar(code) {
  const c = String.fromCharCode(code);
  const esc = { '\n': '\\n', '\t': '\\t', '\r': '\\r', "'": "\\'", '\\': '\\\\', '\0': '\\u0000' }[c];
  return `'${esc ?? c}'`;
}

/** ビューに見せる書き方（スカラー） */
export function literalOf(v) {
  if (v === null || v === undefined) return 'null';
  if (v instanceof JString) return quoteString(v.s);
  if (v instanceof JChar) return quoteChar(v.code);
  return javaStr(v);
}
