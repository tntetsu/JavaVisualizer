/**
 * builtins.js — 組み込みのクラスとメソッド（Phase 0 スパイク）
 *
 * System.out（println・print・printf）、Math、Integer、Double、Character、String の static メソッドと
 * インスタンスのメソッド、Arrays.toString、String.format。
 *
 * 組み込みのクラスは JBuiltin（スナップショットでは参照を保持する）。メンバーは定数か関数
 * (args, ctx) => value。ctx.str(v) は String.valueOf（ユーザーの toString を呼ぶ）。
 */
import {
  JavaError, makeDouble, makeChar, makeString, makeArray, makeAsList, isPrimitiveType,
  isInt, isLong, isDouble, isChar, isBool, isString, isArray, isCharArray, charsText, charsRange, coerce, num, doubleToString, shortestDecimal,
} from './values.js';

import { isBigInteger, BIGINTEGER_STATIC } from './bigint.js';
import { isTime, TIME, timeMembers } from './time.js';
import { isJavaWhitespace, strip, stripLeading, stripTrailing, isBlank, trim, javaRegExp, splitJava } from './strings.js';

export class JBuiltin {
  constructor(name, members, pkg = 'java.lang') {
    this.name = name;
    this.members = Object.assign(Object.create(null), members);   // JS の Object.prototype の valueOf・toString などを拾わない（台帳 XR-069）
    this.pkg = pkg;
  }
  toString() { return `class ${this.name}`; }
}
export const isBuiltin = (v) => v instanceof JBuiltin;

const S = (s) => makeString(s);
const argErr = (name) => new JavaError('IllegalArgumentException', name);

// ── 書式（printf・String.format） ────────────────────────────────────────────

const shortestDigits = shortestDecimal;

/**
 * 小数点以下 prec 桁に HALF_UP で丸めた 10 進の文字列（Java の Formatter と同じく、最短の桁をもとに丸める）
 * @returns {string} 例 '3.14'
 */
export function fixedHalfUp(a, prec) {
  if (a === 0) return prec > 0 ? `0.${'0'.repeat(prec)}` : '0';
  const { digits, exp } = shortestDigits(a);
  // 小数点の位置：digits の先頭の桁は 10^exp の位
  let intDigits, fracDigits;
  if (exp >= 0) {
    intDigits = digits.slice(0, exp + 1).padEnd(exp + 1, '0');
    fracDigits = digits.slice(exp + 1);
  } else {
    intDigits = '0';
    fracDigits = '0'.repeat(-exp - 1) + digits;
  }
  if (fracDigits.length <= prec) {
    const f = fracDigits.padEnd(prec, '0');
    return prec > 0 ? `${intDigits}.${f}` : intDigits;
  }
  const keep = intDigits + fracDigits.slice(0, prec);
  const roundUp = fracDigits[prec] >= '5';
  let n = BigInt(keep) + (roundUp ? 1n : 0n);
  let s = n.toString().padStart(keep.length, '0');
  const ip = s.slice(0, s.length - prec) || '0';
  const fp = s.slice(s.length - prec);
  return prec > 0 ? `${ip}.${fp}` : ip;
}

/** %e の形（1.234560e+01） */
function expHalfUp(a, prec) {
  if (a === 0) return `${prec > 0 ? `0.${'0'.repeat(prec)}` : '0'}e+00`;
  const { digits, exp } = shortestDigits(a);
  let e = exp;
  let d = digits;
  if (d.length > prec + 1) {
    const keep = d.slice(0, prec + 1);
    let n = BigInt(keep) + (d[prec + 1] >= '5' ? 1n : 0n);
    let s = n.toString();
    if (s.length > keep.length) { e += 1; s = s.slice(0, -1); }
    d = s;
  } else d = d.padEnd(prec + 1, '0');
  const mant = prec > 0 ? `${d[0]}.${d.slice(1)}` : d[0];
  return `${mant}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
}

const group = (intStr) => intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function boxedName(v) {
  if (isInt(v)) return 'java.lang.Integer';
  if (isLong(v)) return 'java.lang.Long';
  if (isDouble(v)) return 'java.lang.Double';
  if (isChar(v)) return 'java.lang.Character';
  if (isBool(v)) return 'java.lang.Boolean';
  if (isString(v)) return 'java.lang.String';
  // printf("%d", オブジェクト) の例外の文面（本物の getClass().getName()：Main$Point・[I・java.util.ArrayList）
  if (isArray(v)) return arrayName(v.__jelem);
  if (v && v.__type__ === 'JObject') return v.cls.binaryName;
  if (Array.isArray(v) && /^(ArrayList|LinkedList|Stack|ArrayDeque|PriorityQueue)$/.test(v.__jlist ?? '')) return `java.util.${v.__jlist}`;
  if (v && v.__type__ === 'JMap') return `java.util.${v.kind}`;
  if (Array.isArray(v) && v.__jset) return `java.util.${v.__jset}`;
  if (isBigInteger(v)) return 'java.math.BigInteger';
  if (isTime(v)) return `${TIME[v.kind].pkg}.${v.kind}`;
  return 'java.lang.Object';
}

/** 配列のクラスの名前（int[] → [I、String[] → [Ljava.lang.String;） */
function arrayName(elem) {
  const P = { int: 'I', long: 'J', double: 'D', char: 'C', boolean: 'Z', short: 'S', byte: 'B', float: 'F' };
  if (elem?.endsWith('[]')) return `[${arrayName(elem.slice(0, -2))}`;
  return P[elem] ? `[${P[elem]}` : `[L${elem === 'String' || elem === 'Object' ? `java.lang.${elem}` : elem};`;
}

/**
 * Java の Formatter（printf・String.format）の主な書式：%d %s %S %f %e %c %b %x %X %o %n %%、
 * フラグ - 0 + 空白 , (、幅、精度、引数の番号（%1$d）
 */
export function javaFormat(fmt, args, ctx) {
  let ai = 0;
  const SPEC = /%(\d+\$)?([-#+ 0,(]*)(\d+)?(\.\d+)?([a-zA-Z%])/g;
  // 本物の Formatter と同じく、はじめに書式の全体を読んで、知らない変換（%q）があれば何も書かずに例外にする
  for (const m of fmt.matchAll(SPEC)) {
    if (!'dxXofeEsScbBn%'.includes(m[5])) throw new JavaError('UnknownFormatConversionException', `Conversion = '${m[5]}'`);
  }
  // 前から順に書き、型の合わない所で例外にする。そこまでに書いた文字は e.partial に持たせる（printf はそれを書き出してから投げる）
  let out = '', last = 0;
  try {
    for (const m of fmt.matchAll(SPEC)) {
      out += fmt.slice(last, m.index) + formatSpec(...m);
      last = m.index + m[0].length;
    }
  } catch (e) {
    if (e instanceof JavaError) e.partial = out + fmt.slice(last, fmt.slice(last).search(/%/) + last);
    throw e;
  }
  return out + fmt.slice(last);

  function formatSpec(spec, idx, flags, width, precS, conv) {
    if (conv === 'n') return '\n';
    if (conv === '%') return pad('%', flags, width);
    let arg;
    if (idx) arg = args[Number(idx.slice(0, -1)) - 1];
    else {
      if (ai >= args.length) throw new JavaError('MissingFormatArgumentException', `Format specifier '${spec}'`);
      arg = args[ai++];
    }
    const prec = precS ? Number(precS.slice(1)) : null;
    const badConv = () => new JavaError('IllegalFormatConversionException', `${conv} != ${boxedName(arg)}`);
    switch (conv) {
      case 'd': {
        if (arg === null) return pad('null', flags, width);
        if (isBigInteger(arg)) arg = arg.v;
        if (!isInt(arg) && !isLong(arg)) throw badConv();
        let s = (arg < 0 ? -BigInt(arg) : BigInt(arg)).toString();
        if (flags.includes(',')) s = group(s);
        return signPad(s, arg < 0, flags, width);
      }
      case 'x': case 'X': case 'o': {
        if (isBigInteger(arg)) {   // 幅が決まっていないので、負の数は - を付けて書く（ADR-037）
          const s = (arg.v < 0n ? -arg.v : arg.v).toString(conv === 'o' ? 8 : 16);
          return signPad(conv === 'X' ? s.toUpperCase() : s, arg.v < 0n, flags, width);
        }
        if (!isInt(arg) && !isLong(arg)) throw badConv();
        const bits = isLong(arg) ? 64 : 32;
        const u = BigInt.asUintN(bits, BigInt(arg));
        let s = u.toString(conv === 'o' ? 8 : 16);
        if (conv === 'X') s = s.toUpperCase();
        return pad(s, flags, width);
      }
      case 'f': case 'e': case 'E': {
        if (arg === null) return pad('null', flags, width);
        if (!isDouble(arg)) throw badConv();
        const v = arg.v;
        if (Number.isNaN(v)) return pad('NaN', flags, width);
        if (!Number.isFinite(v)) return signPad('Infinity', v < 0, flags, width);
        const p = prec ?? 6;
        let s = conv === 'f' ? fixedHalfUp(Math.abs(v), p) : expHalfUp(Math.abs(v), p);
        if (conv === 'E') s = s.toUpperCase();
        if (flags.includes(',') && conv === 'f') { const [i, f] = s.split('.'); s = group(i) + (f !== undefined ? `.${f}` : ''); }
        return signPad(s, v < 0 || Object.is(v, -0), flags, width);
      }
      case 's': case 'S': {
        let s = ctx.str(arg);
        if (prec !== null) s = s.slice(0, prec);
        if (conv === 'S') s = s.toUpperCase();
        return pad(s, flags, width);
      }
      case 'c': {
        if (arg === null) return pad('null', flags, width);
        if (isChar(arg)) return pad(String.fromCharCode(arg.code), flags, width);
        if (isInt(arg)) return pad(String.fromCodePoint(arg), flags, width);
        throw badConv();
      }
      case 'b': case 'B': {
        const s = String(arg === null ? false : isBool(arg) ? arg : true);
        return pad(conv === 'B' ? s.toUpperCase() : s, flags, width);
      }
    }
    throw new JavaError('UnknownFormatConversionException', `Conversion = '${conv}'`);
  }
}

function pad(s, flags, width) {
  const w = width ? Number(width) : 0;
  if (s.length >= w) return s;
  return flags.includes('-') ? s.padEnd(w) : s.padStart(w);
}

function signPad(body, negative, flags, width) {
  let sign = negative ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
  let s = body;
  if (negative && flags.includes('(')) { sign = ''; s = `(${body})`; }
  const w = width ? Number(width) : 0;
  if (flags.includes('0') && !flags.includes('-')) return sign + s.padStart(Math.max(0, w - sign.length), '0');
  return pad(sign + s, flags, width);
}

// ── 数の解析 ──────────────────────────────────────────────────────────────────

/** 整数の文字列を読む（Integer.parseInt は bits = 32、Long.parseLong は bits = 64）。BigInt を返す */
function parseWhole(s, radix, bits) {
  const str = s === null ? null : s.s;
  const fail = () => new JavaError('NumberFormatException', str === null ? `Cannot parse null string${bits === 32 ? ': null' : ''}` : `For input string: "${str}"${radix !== 10 ? ` under radix ${radix}` : ''}`);
  if (str === null || str === '') throw fail();
  const digits = radix === 10 ? /^[+-]?\d+$/ : radix === 16 ? /^[+-]?[0-9a-fA-F]+$/ : radix === 2 ? /^[+-]?[01]+$/ : /^[+-]?[0-7]+$/;
  if (!digits.test(str)) throw fail();
  const neg = str[0] === '-';
  const body = str.replace(/^[+-]/, '');
  const prefix = radix === 16 ? '0x' : radix === 2 ? '0b' : radix === 8 ? '0o' : '';
  let v = BigInt(prefix + body);
  if (neg) v = -v;
  if (BigInt.asIntN(bits, v) !== v) throw fail();
  return v;
}
export const parseIntJava = (s, radix = 10) => Number(parseWhole(s, radix, 32));
const parseLongJava = (s, radix = 10) => parseWhole(s, radix, 64);
const toLong = (v) => (isLong(v) ? v : BigInt(num(v)));

export function parseDoubleJava(s) {
  if (s === null) throw new JavaError('NullPointerException', null);
  const t = trim(s.s);
  if (/^[+-]?(NaN|Infinity)$/.test(t)) return makeDouble(Number(t));
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[fFdD]?$/.test(t)) {
    throw new JavaError('NumberFormatException', t === '' ? 'empty String' : `For input string: "${s.s}"`);
  }
  return makeDouble(Number(t.replace(/[fFdD]$/, '')));
}

// ── String のメソッド ─────────────────────────────────────────────────────────

const sioobe = (msg) => new JavaError('StringIndexOutOfBoundsException', msg);

function needInt(v, what) {
  if (isChar(v)) return v.code;   // char を渡すと、文字コードの int になる（台帳 XR-082）
  if (!isInt(v)) throw argErr(`${what}: int が必要です`);
  return v;
}

/** String のインスタンスのメソッド。見つからなければ undefined を返す */
export function callStringMethod(str, name, args, ctx) {
  const s = str.s;
  const a0 = args[0];
  switch (name) {
    case 'length': return s.length;
    case 'charAt': {
      const i = needInt(a0, 'charAt');
      if (i < 0 || i >= s.length) throw sioobe(`Index ${i} out of bounds for length ${s.length}`);
      return makeChar(s.charCodeAt(i));
    }
    case 'substring': {
      const b = needInt(a0, 'substring');
      const e = args.length > 1 ? needInt(args[1], 'substring') : s.length;
      if (b < 0 || e > s.length || b > e) throw sioobe(`begin ${b}, end ${e}, length ${s.length}`);
      return S(s.slice(b, e));
    }
    case 'indexOf': case 'lastIndexOf': {
      const t = isChar(a0) ? String.fromCharCode(a0.code) : isInt(a0) ? String.fromCodePoint(a0) : ctx.str(a0);
      if (name === 'indexOf') return args.length > 1 ? s.indexOf(t, Math.max(0, num(args[1]))) : s.indexOf(t);
      return args.length > 1 ? s.lastIndexOf(t, num(args[1])) : s.lastIndexOf(t);
    }
    case 'equals': return isString(a0) && a0.s === s;
    case 'equalsIgnoreCase': return isString(a0) && a0.s.toLowerCase() === s.toLowerCase();
    case 'compareTo': {
      if (a0 === null) throw new JavaError('NullPointerException', null);
      const t = a0.s;
      const n = Math.min(s.length, t.length);
      for (let i = 0; i < n; i++) if (s.charCodeAt(i) !== t.charCodeAt(i)) return s.charCodeAt(i) - t.charCodeAt(i);
      return s.length - t.length;
    }
    case 'isEmpty': return s.length === 0;
    case 'isBlank': return isBlank(s);
    case 'contains': return s.includes(ctx.str(a0));
    case 'startsWith': return s.startsWith(a0.s);
    case 'endsWith': return s.endsWith(a0.s);
    case 'toUpperCase': return S(s.toUpperCase());
    case 'toLowerCase': return S(s.toLowerCase());
    case 'trim': return S(trim(s));
    case 'strip': return S(strip(s));
    case 'stripLeading': return S(stripLeading(s));
    case 'stripTrailing': return S(stripTrailing(s));
    case 'concat': return S(s + a0.s);
    case 'repeat': {
      const n = needInt(a0, 'repeat');
      if (n < 0) throw argErr(`count is negative: ${n}`);
      return S(s.repeat(n));
    }
    case 'replace': {
      const f = isChar(a0) ? String.fromCharCode(a0.code) : a0.s;
      const t = isChar(args[1]) ? String.fromCharCode(args[1].code) : args[1].s;
      return S(s.split(f).join(t));
    }
    case 'toCharArray': return makeArray('char', [...s].map(c => makeChar(c.charCodeAt(0))));
    case 'split': {
      if (a0 === null) throw new JavaError('NullPointerException', null);
      const re = javaRegExp(a0.s);
      if (!re) ctx.unsupported(`正規表現「${a0.s}」`, `the regular expression "${a0.s}"`);
      return makeArray('String', splitJava(s, re, args.length > 1 ? num(args[1]) : 0).map(S));
    }
    case 'hashCode': {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
      return h;
    }
    case 'formatted': return S(javaFormat(s, args, ctx));   // "%d items".formatted(3)（Java 15 以降）
    case 'toString': case 'intern': return name === 'intern' ? ctx.intern(s) : str;
  }
  return undefined;
}

// ── 組み込みのクラス ──────────────────────────────────────────────────────────

const ddd = (f) => (args) => makeDouble(f(...args.map(num)));

/**
 * Math.round：double は round(double)（floor(x + 0.5)。long を返す）。int・long・char は、本物と同じく round(float) が選ばれ、
 * float に変換してから丸めて int を返す（16777217 は 16777216 に、int の範囲の外は端の値になる）
 */
function mathRound(v) {
  if (isDouble(v)) {
    const x = v.v;
    if (Number.isNaN(x)) return 0n;
    return BigInt(Math.floor(x + 0.5));
  }
  const f = Math.fround(num(v));
  const r = Math.floor(Math.fround(f + 0.5));
  return r >= 2147483647 ? 2147483647 : r <= -2147483648 ? -2147483648 : r;
}

/** Math.floorDiv・floorMod（負の数の方向に切り捨てる割り算とその余り。int か long。floorMod(long, int) は int を返す） */
function floorDivMod(kind, a, b) {
  if (isLong(a) || isLong(b)) {
    const x = isLong(a) ? a : BigInt(num(a)), y = isLong(b) ? b : BigInt(num(b));
    if (y === 0n) throw new JavaError('ArithmeticException', '/ by zero');
    let q = x / y;
    if ((x % y !== 0n) && ((x < 0n) !== (y < 0n))) q -= 1n;
    if (kind === 'mod') return isLong(b) ? x - q * y : Number(x - q * y);
    return BigInt.asIntN(64, q);
  }
  const x = num(a), y = num(b);
  if (y === 0) throw new JavaError('ArithmeticException', '/ by zero');
  const q = Math.floor(x / y);
  return (kind === 'div' ? q : x - q * y) | 0;
}

/**
 * Math.addExact など：int か long の範囲に収まらない結果を、あふれさせずに ArithmeticException にする（台帳 XR-065）。
 * 引数に long があれば long の版、なければ int の版。calc は BigInt の計算
 */
const exact = (calc) => (args) => {
  const long = args.some(isLong);
  const r = calc(...args.map(a => (isLong(a) ? a : BigInt(num(a)))));
  if (BigInt.asIntN(long ? 64 : 32, r) !== r) throw new JavaError('ArithmeticException', `${long ? 'long' : 'integer'} overflow`);
  return long ? r : Number(r);
};

/** Math.toIntExact(long)：int に収まらなければ例外 */
function toIntExact(v) {
  const r = isLong(v) ? v : BigInt(num(v));
  if (BigInt.asIntN(32, r) !== r) throw new JavaError('ArithmeticException', 'integer overflow');
  return Number(r);
}

/** Math.absExact：最小の値だけは、絶対値が同じ型に収まらない（文面は本物と同じ） */
function absExact(v) {
  if (isLong(v) ? v === -(1n << 63n) : num(v) === -2147483648) {
    throw new JavaError('ArithmeticException', `Overflow to represent absolute value of ${isLong(v) ? 'Long' : 'Integer'}.MIN_VALUE`);
  }
  return absOrMinMax('abs', [v]);
}

function absOrMinMax(name, args) {
  const [a, b] = args;
  const pick = (f) => {
    if (isDouble(a) || isDouble(b)) return makeDouble(f(num(a), num(b ?? 0)));
    if (isLong(a) || isLong(b)) { const x = BigInt(num(a)), y = b === undefined ? 0n : BigInt(isLong(b) ? b : num(b)); return f === Math.max ? (x > y ? x : y) : (x < y ? x : y); }
    return f(num(a), num(b ?? 0));
  };
  if (name === 'abs') {
    if (isDouble(a)) return makeDouble(Math.abs(a.v));
    if (isLong(a)) return BigInt.asIntN(64, a < 0n ? -a : a);
    return Math.abs(num(a)) | 0;
  }
  return pick(name === 'max' ? Math.max : Math.min);
}

/**
 * Math.random() の乱数。実行ごとに同じ列にすると、本物の Java と結果は違っても何度でも同じ動きを見られる。
 * Phase 0 では 48 ビットの線形合同法（java.util.Random と同じ式）を種 42 で使う
 */
let seed = 0n;
export function resetRandom(s = 42n) { seed = (BigInt(s) ^ 0x5DEECE66Dn) & ((1n << 48n) - 1n); }
function nextBits(bits) {
  seed = (seed * 0x5DEECE66Dn + 0xBn) & ((1n << 48n) - 1n);
  return Number(seed >> BigInt(48 - bits));
}
resetRandom();

/** Character.toUpperCase・toLowerCase：char なら char、int（コードポイント）なら int を返す。1 文字にならない変換（ß → SS）は、本物と同じくそのまま */
function caseOf(c, f) {
  const t = String.fromCodePoint(num(c))[f]();
  // 小文字が 2 文字になるもの（İ → i と結合文字）は、本物は 1 文字目
  const code = [...t].length === 1 || f === 'toLowerCase' ? t.codePointAt(0) : num(c);
  return isChar(c) ? makeChar(code) : code;
}

/** println(char[]) は文字を並べて出す（ほかの配列は [I@… の形） */
function printArg(v) {
  return isCharArray(v) ? makeString(charsText(v)) : v;
}

export function createBuiltins() {
  const printf = (args, ctx) => {
    let text;
    try {
      text = javaFormat(args[0].s, args.slice(1), ctx);
    } catch (e) {
      if (e.partial) ctx.write(e.partial);   // 本物は、例外の前までの文字を書き出している
      throw e;
    }
    ctx.write(text);
    return null;
  };
  const out = new JBuiltin('PrintStream', {
    println: (args, ctx) => { ctx.write((args.length ? ctx.str(printArg(args[0])) : '') + '\n'); },
    print: (args, ctx) => { ctx.write(ctx.str(printArg(args[0]))); },
    printf, format: printf,   // format は printf の別名（ADR-035）
  }, 'java.io');
  return new Map([
    ['System', new JBuiltin('System', { out, in: new JBuiltin('InputStream', {}, 'java.io') })],
    ['Math', new JBuiltin('Math', {
      PI: makeDouble(Math.PI), E: makeDouble(Math.E),
      abs: (a) => absOrMinMax('abs', a), max: (a) => absOrMinMax('max', a), min: (a) => absOrMinMax('min', a),
      pow: ddd(Math.pow), sqrt: ddd(Math.sqrt), cbrt: ddd(Math.cbrt), floor: ddd(Math.floor), ceil: ddd(Math.ceil),
      sin: ddd(Math.sin), cos: ddd(Math.cos), tan: ddd(Math.tan), log: ddd(Math.log), log10: ddd(Math.log10), exp: ddd(Math.exp),
      hypot: ddd(Math.hypot), atan2: ddd(Math.atan2),
      round: ([v]) => mathRound(v),
      floorDiv: ([a, b]) => floorDivMod('div', a, b),
      floorMod: ([a, b]) => floorDivMod('mod', a, b),
      addExact: exact((a, b) => a + b), subtractExact: exact((a, b) => a - b), multiplyExact: exact((a, b) => a * b),
      incrementExact: exact(a => a + 1n), decrementExact: exact(a => a - 1n), negateExact: exact(a => -a),
      toIntExact: ([v]) => toIntExact(v), absExact: ([v]) => absExact(v),
      random: () => makeDouble((nextBits(26) * 2 ** 27 + nextBits(27)) * 2 ** -53),
    })],
    ['Integer', new JBuiltin('Integer', {
      MAX_VALUE: 2147483647, MIN_VALUE: -2147483648,
      parseInt: ([s, r]) => parseIntJava(s, r ?? 10),
      valueOf: ([s, r]) => (isString(s) || s === null ? parseIntJava(s, r ?? 10) : num(s)),
      // 引数は int。char を渡すと文字コードの int になる（num。台帳 XR-082）
      toString: ([v, r]) => S(r ? (num(v) < 0 ? '-' : '') + Math.abs(num(v)).toString(num(r)) : String(num(v))),
      toBinaryString: ([v]) => S((num(v) >>> 0).toString(2)),
      toHexString: ([v]) => S((num(v) >>> 0).toString(16)),
      compare: ([a, b]) => (num(a) < num(b) ? -1 : num(a) > num(b) ? 1 : 0),
      sum: ([a, b]) => (num(a) + num(b)) | 0,
      max: ([a, b]) => Math.max(num(a), num(b)),
      min: ([a, b]) => Math.min(num(a), num(b)),
    })],
    ['Long', new JBuiltin('Long', {
      MAX_VALUE: 9223372036854775807n, MIN_VALUE: -9223372036854775808n,
      parseLong: ([s, r]) => parseLongJava(s, r ?? 10),
      valueOf: ([s, r]) => (isString(s) || s === null ? parseLongJava(s, r ?? 10) : toLong(s)),
      toString: ([v, r]) => S(toLong(v).toString(r ?? 10)),
      toBinaryString: ([v]) => S(BigInt.asUintN(64, toLong(v)).toString(2)),
      toHexString: ([v]) => S(BigInt.asUintN(64, toLong(v)).toString(16)),
      compare: ([a, b]) => (toLong(a) < toLong(b) ? -1 : toLong(a) > toLong(b) ? 1 : 0),
      sum: ([a, b]) => BigInt.asIntN(64, toLong(a) + toLong(b)),
      max: ([a, b]) => (toLong(a) > toLong(b) ? toLong(a) : toLong(b)),
      min: ([a, b]) => (toLong(a) < toLong(b) ? toLong(a) : toLong(b)),
    })],
    ['Double', new JBuiltin('Double', {
      MAX_VALUE: makeDouble(Number.MAX_VALUE), MIN_VALUE: makeDouble(Number.MIN_VALUE),
      POSITIVE_INFINITY: makeDouble(Infinity), NEGATIVE_INFINITY: makeDouble(-Infinity), NaN: makeDouble(NaN),
      parseDouble: ([s]) => parseDoubleJava(s),
      valueOf: ([s]) => (isString(s) || s === null ? parseDoubleJava(s) : makeDouble(num(s))),
      toString: ([v]) => S(doubleToString(num(v))),
      isNaN: ([v]) => Number.isNaN(num(v)),
      compare: ([a, b]) => (num(a) < num(b) ? -1 : num(a) > num(b) ? 1 : 0),
    })],
    ['Character', new JBuiltin('Character', {
      valueOf: ([c]) => c,
      toString: ([c]) => S(String.fromCodePoint(num(c))),
      // どれも char でも、コードポイントの int でも（isLetter(90)。台帳 XR-082）
      isDigit: ([c]) => /\p{Nd}/u.test(String.fromCodePoint(num(c))),
      isLetter: ([c]) => /\p{L}/u.test(String.fromCodePoint(num(c))),
      isLetterOrDigit: ([c]) => /[\p{L}\p{Nd}]/u.test(String.fromCodePoint(num(c))),
      isUpperCase: ([c]) => /\p{Lu}/u.test(String.fromCodePoint(num(c))),
      isLowerCase: ([c]) => /\p{Ll}/u.test(String.fromCodePoint(num(c))),
      isWhitespace: ([c]) => isJavaWhitespace(String.fromCodePoint(num(c))),   // char でも、コードポイントの int でも
      toUpperCase: ([c]) => caseOf(c, 'toUpperCase'),
      toLowerCase: ([c]) => caseOf(c, 'toLowerCase'),
      getNumericValue: ([c]) => { const d = parseInt(String.fromCodePoint(num(c)), 36); return Number.isNaN(d) ? -1 : d; },
    })],
    ['String', new JBuiltin('String', {
      // valueOf(char[])・valueOf(char[], 始まり, 個数)（台帳 XR-082）
      valueOf: ([v, off, count], ctx) => S(off === undefined ? ctx.str(printArg(v)) : charsRange(v, off, count)),
      format: (args, ctx) => S(javaFormat(args[0].s, args.slice(1), ctx)),
      join: ([sep, ...rest], ctx) => {
        const items = rest.length === 1 && Array.isArray(rest[0]) ? rest[0] : rest;
        return S(items.map(x => ctx.str(x)).join(sep.s));
      },
    })],
    // java.util.Objects（ADR-030）
    ['Objects', new JBuiltin('Objects', {
      // 可変長引数：参照型の配列を 1 つ渡せば、その要素（本物の Arrays.hashCode と同じ計算）
      hash: (args, ctx) => (args.length === 1 && isArray(args[0]) && !isPrimitiveType(args[0].__jelem) ? args[0] : args)
        .reduce((h, x) => (Math.imul(31, h) + ctx.hashCode(x)) | 0, 1),
      hashCode: ([x], ctx) => ctx.hashCode(x),
      equals: ([a, b], ctx) => (a === null || b === null ? a === b : ctx.equals(a, b)),
      toString: ([x, d], ctx) => (x === null && d !== undefined ? d : S(ctx.str(x))),
      isNull: ([x]) => x === null,
      nonNull: ([x]) => x !== null,
      requireNonNull: ([x, m], ctx) => {
        if (x !== null) return x;
        const msg = m === undefined || m === null ? null : isString(m) ? m : ctx.call(m, [], 'get');
        const e = new JavaError('NullPointerException', msg === null ? null : msg.s);
        e.hint = 'Objects.requireNonNull に渡した値が null でした';
        throw e;
      },
      requireNonNullElse: ([x, d]) => {
        if (x === null && d === null) throw new JavaError('NullPointerException', 'defaultObj');
        return x ?? d;
      },
    }, 'java.util')],
    ['BigInteger', new JBuiltin('BigInteger', BIGINTEGER_STATIC, 'java.math')],   // ADR-037
    ...Object.keys(TIME).map(k => [k, new JBuiltin(k, timeMembers(k), TIME[k].pkg)]),   // ADR-038
    ['Arrays', new JBuiltin('Arrays', {
      toString: ([a], ctx) => S(a === null ? 'null' : `[${a.map(x => ctx.str(x)).join(', ')}]`),
      // Arrays.deepToString：入れ子の配列を何段でも [[1, 2], [3, 4]] の形で（ADR-024）
      deepToString: ([a], ctx) => S(deepString(a, ctx)),
      // Arrays.asList(配列)・(要素…)：配列をそのまま使うリスト（ADR-024）。要素を並べたときは、本物と同じく配列を作ってから包む。
      // int[] などのプリミティブの配列は、本物と同じく 1 つの要素（List<int[]>）
      asList: (args) => {
        if (args.length === 1 && isArray(args[0]) && !isPrimitiveType(args[0].__jelem)) return makeAsList(args[0]);
        return makeAsList(makeArray(elemTypeOfValues(args), args));
      },
      // Arrays.sort(配列)・(配列, 比べ方)・(配列, 始め, 終わり)・(配列, 始め, 終わり, 比べ方)。終わりは含まない
      sort: (args, ctx) => {
        const [a] = args;
        const ranged = args.length >= 3;
        const [from, to] = ranged ? arrayRange(a, args[1], args[2]) : [0, a.length];
        const c = ranged ? args[3] : args[1];
        const part = a.slice(from, to);
        // 比べ方があれば安定なソート（ADR-010）。なければ自然な順：自作の Comparable は compareTo を呼ぶ（ADR-036）
        const cmp = c !== undefined && c !== null ? (x, y) => sign(ctx.call(c, [x, y], 'compare')) : (x, y) => ctx.natural(x, y);
        const sorted = part.map((x, i) => [x, i]).sort((p, q) => cmp(p[0], q[0]) || p[1] - q[1]).map(([x]) => x);
        sorted.forEach((x, i) => { a[from + i] = x; });
        return undefined;
      },
      // Arrays.fill(配列, 値)・(配列, 始め, 終わり, 値)
      fill: (args) => {
        const [a] = args;
        const v = coerce(args.at(-1), a.__jelem);   // 値は要素の型に広げる（double[] に int、int[] に char。台帳 XR-082）
        if (args.length >= 4) a.fill(v, ...arrayRange(a, num(args[1]), num(args[2])));
        else a.fill(v);
        return undefined;
      },
    }, 'java.util')],
  ]);
}


/** Arrays.deepToString の中身（配列は入れ子に、ほかは String.valueOf） */
function deepString(a, ctx) {
  if (a === null) return 'null';
  return `[${a.map(x => (isArray(x) ? deepString(x, ctx) : ctx.str(x))).join(', ')}]`;
}

/** Arrays.asList(要素…) が作る配列の要素の型（値がみな同じ型ならその型、ほかは Object） */
function elemTypeOfValues(vs) {
  const typeOf = (v) => (isString(v) ? 'String' : isInt(v) ? 'Integer' : isLong(v) ? 'Long' : isDouble(v) ? 'Double' : isChar(v) ? 'Character'
    : isBool(v) ? 'Boolean' : isArray(v) ? `${v.__jelem}[]` : v?.__type__ === 'JObject' ? v.cls.name : 'Object');
  const ts = [...new Set(vs.filter(v => v !== null).map(typeOf))];
  return ts.length === 1 ? ts[0] : 'Object';
}

/** Arrays.sort・fill の範囲（始め・終わり）を調べる。本物の Arrays.rangeCheck と同じ例外と文面 */
function arrayRange(a, fromV, toV) {
  const from = num(fromV);
  const to = num(toV);
  if (from > to) throw new JavaError('IllegalArgumentException', `fromIndex(${from}) > toIndex(${to})`);
  if (from < 0) throw new JavaError('ArrayIndexOutOfBoundsException', `Array index out of range: ${from}`);
  if (to > a.length) throw new JavaError('ArrayIndexOutOfBoundsException', `Array index out of range: ${to}`);
  return [from, to];
}

/** 比べた結果（int・long）を JS の数に */
const sign = (r) => (typeof r === 'bigint' ? Number(r) : num(r));

// ── Scanner（入力欄から読む。ADR-005） ─────────────────────────────────────────

const INT_RE = /^[+-]?\d+$/;
const DOUBLE_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$|^[+-]?(NaN|Infinity)$/;

/**
 * new Scanner(System.in)。input は入力欄の内容（文字列）。区切りは空白（java.util.Scanner の既定）。
 * nextInt などはトークンを読み、行の残りは nextLine が返す（nextInt のあとの nextLine が "" になるのも本物と同じ）
 * @param {{ text: string, pos: number }} input 実行ごとに 1 つ（複数の Scanner は同じ入力を読み進める）
 */
export function createScanner(input) {
  const noSuch = (msg = null) => new JavaError('NoSuchElementException', msg);
  const mismatch = (msg = null) => new JavaError('InputMismatchException', msg);
  const skipSpace = () => { while (input.pos < input.text.length && isJavaWhitespace(input.text[input.pos])) input.pos++; };
  /** 次のトークン（読み進めない）。なければ null */
  const peek = () => {
    let i = input.pos;
    while (i < input.text.length && isJavaWhitespace(input.text[i])) i++;
    if (i >= input.text.length) return null;
    let j = i;
    while (j < input.text.length && !isJavaWhitespace(input.text[j])) j++;
    return { tok: input.text.slice(i, j), end: j };
  };
  const take = () => { const p = peek(); if (!p) throw noSuch(); input.pos = p.end; return p.tok; };
  const intTok = (bits) => {
    const p = peek();
    if (!p) throw noSuch();
    if (!INT_RE.test(p.tok)) throw mismatch();
    const v = BigInt(p.tok);
    const lim = 1n << BigInt(bits - 1);
    if (v >= lim || v < -lim) throw mismatch(`For input string: "${p.tok}"`);
    input.pos = p.end;
    return v;
  };
  return new JBuiltin('Scanner', {
    nextInt: () => Number(intTok(32)),
    nextLong: () => intTok(64),
    nextDouble: () => {
      const p = peek();
      if (!p) throw noSuch();
      if (!DOUBLE_RE.test(p.tok)) throw mismatch();
      input.pos = p.end;
      return makeDouble(Number(p.tok));
    },
    nextBoolean: () => {
      const p = peek();
      if (!p) throw noSuch();
      if (!/^(true|false)$/i.test(p.tok)) throw mismatch();
      input.pos = p.end;
      return p.tok.toLowerCase() === 'true';
    },
    next: () => S(take()),
    nextLine: () => {
      if (input.pos >= input.text.length) throw noSuch('No line found');
      let j = input.text.indexOf('\n', input.pos);
      if (j < 0) j = input.text.length;
      const line = input.text.slice(input.pos, j).replace(/\r$/, '');
      input.pos = Math.min(j + 1, input.text.length + 1);
      return S(line);
    },
    hasNext: () => peek() !== null,
    hasNextInt: () => { const p = peek(); return !!p && INT_RE.test(p.tok) && BigInt(p.tok) < 2147483648n && BigInt(p.tok) >= -2147483648n; },
    hasNextDouble: () => { const p = peek(); return !!p && DOUBLE_RE.test(p.tok); },
    hasNextLine: () => input.pos < input.text.length,
    close: () => undefined,
  }, 'java.util');
}

// ── java.util.Random（種を決めれば本物と同じ列。ADR-022） ─────────────────────────────

const MULT = 0x5DEECE66Dn;
const MASK48 = (1n << 48n) - 1n;

/**
 * new Random()・new Random(種)。計算は本物の API の説明のとおり（48 ビットの線形合同法）。
 * 種を決めないときは、本物と同じく実行ごとに違う種で始める（1 回の実行の中の値は、記録したトレースで何度でも同じ）
 * @param {bigint|number|null} s 種（int か long）。null なら決めない
 */
export function createRandom(s = null) {
  let seed = 0n;
  let nextGaussian = null;   // nextGaussian() の 2 つ目の値の取っておき（本物の haveNextNextGaussian）
  const setSeed = (v) => { seed = (BigInt(v) ^ MULT) & MASK48; nextGaussian = null; };
  /** next(bits)：本物と同じく、上から bits ビットを int にする（32 ビットなら符号つき） */
  const next = (bits) => {
    seed = (seed * MULT + 0xBn) & MASK48;
    return Number(BigInt.asIntN(32, seed >> BigInt(48 - bits)));
  };
  const nextInt = () => next(32);
  const nextDouble = () => (next(26) * 2 ** 27 + next(27)) * 2 ** -53;
  setSeed(s ?? BigInt(Math.floor(Math.random() * 2 ** 48)));
  return new JBuiltin('Random', {
    nextInt: (args = []) => {
      const [a, b] = args.map(v => (isChar(v) ? v.code : v));   // char は文字コードの int
      if (a === undefined) return nextInt();
      if (b === undefined) {
        // nextInt(bound)：2 のべき乗なら掛け算、ほかは偏りが出る値を捨てて取り直す
        if (a <= 0) throw argErr('bound must be positive');
        let r = next(31);
        const m = a - 1;
        if ((a & m) === 0) return Number((BigInt(a) * BigInt(r)) >> 31n);
        for (let u = r; ((u - (r = u % a) + m) | 0) < 0; u = next(31));
        return r;
      }
      // nextInt(origin, bound)（Java 17 から。本物の RandomSupport.boundedNextInt と同じ）
      if (a >= b) throw argErr('bound must be greater than origin');
      let r = nextInt();
      const n = (b - a) | 0, m = (n - 1) | 0;
      if ((n & m) === 0) return ((r & m) + a) | 0;
      if (n > 0) {
        for (let u = r >>> 1; ((u + m - (r = u % n)) | 0) < 0; u = nextInt() >>> 1);
        return (r + a) | 0;
      }
      while (r < a || r >= b) r = nextInt();
      return r;
    },
    nextLong: () => BigInt.asIntN(64, (BigInt(next(32)) << 32n) + BigInt(next(32))),
    nextDouble: () => makeDouble(nextDouble()),
    nextBoolean: () => next(1) !== 0,
    nextGaussian: () => {
      // 本物と同じ極座標法。1 回で 2 つ作り、2 つ目は次の呼び出しに取っておく
      if (nextGaussian !== null) { const g = nextGaussian; nextGaussian = null; return makeDouble(g); }
      let v1, v2, q;
      do {
        v1 = 2 * nextDouble() - 1;
        v2 = 2 * nextDouble() - 1;
        q = v1 * v1 + v2 * v2;
      } while (q >= 1 || q === 0);
      const mul = Math.sqrt(-2 * Math.log(q) / q);
      nextGaussian = v2 * mul;
      return makeDouble(v1 * mul);
    },
    setSeed: ([v]) => { setSeed(isChar(v) ? v.code : v); return undefined; },
  }, 'java.util');
}
