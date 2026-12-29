/**
 * bigint.js — java.math.BigInteger（ADR-037）
 *
 * 値は { v: BigInt } の不変の物。同一性を持つ（== は同じ物かどうか、equals は値）。本物と同じく、valueOf の -16〜16 と
 * ZERO・ONE・TWO・TEN はいつも同じ物で、add(0) などは元の物を返す。スナップショットでは参照を保つ（JDouble と同じ）。
 */
import { JavaError, JBigInteger, isBigInteger, makeString, makeDouble, makeArray, num } from './values.js';

export { isBigInteger };

const SMALL = new Map();
for (let i = -16n; i <= 16n; i++) SMALL.set(i, new JBigInteger(i));
/** BigInteger.valueOf(long)：-16〜16 はいつも同じ物 */
const valueOf = (x) => SMALL.get(x) ?? new JBigInteger(x);
const make = (x) => (x === 0n ? SMALL.get(0n) : new JBigInteger(x));
const ZERO = SMALL.get(0n), ONE = SMALL.get(1n);

const arith = (msg) => new JavaError('ArithmeticException', msg);
const nfe = (msg) => new JavaError('NumberFormatException', msg);
const abs = (x) => (x < 0n ? -x : x);
const bitLength = (x) => (x === 0n || x === -1n ? 0 : bits(x < 0n ? -x - 1n : x));
/** 正の数の 2 進の桁数 */
function bits(x) {
  const hex = x.toString(16);
  return (hex.length - 1) * 4 + (32 - Math.clz32(parseInt(hex[0], 16)));
}
const floorMod = (a, m) => { const r = a % m; return r < 0n ? r + m : r; };

/** 大きさの上限（本物は 2^31 ビット。JS の BigInt と画面の都合で、それより小さい所で同じ例外にする） */
const MAX_BITS = 1 << 24;
const overflow = () => arith('BigInteger would overflow supported range');
const checkSize = (n) => { if (n > MAX_BITS) throw overflow(); };

/** new BigInteger("123")・new BigInteger("ff", 16) */
export function parseBigInteger(s, radix = 10) {
  if (s === null) throw new JavaError('NullPointerException', null);
  if (radix < 2 || radix > 36) throw nfe('Radix out of range');
  const t = s.s;
  if (t.length === 0) throw nfe('Zero length BigInteger');
  const i1 = t.lastIndexOf('-'), i2 = t.lastIndexOf('+');
  let at = 0;
  if (i1 >= 0) {
    if (i1 !== 0 || i2 >= 0) throw nfe('Illegal embedded sign character');
    at = 1;
  } else if (i2 >= 0) {
    if (i2 !== 0) throw nfe('Illegal embedded sign character');
    at = 1;
  }
  if (at === t.length) throw nfe('Zero length BigInteger');
  const body = t.slice(at).toLowerCase();
  let v = 0n;
  const R = BigInt(radix);
  if (radix === 10 && /^\d+$/.test(body)) v = BigInt(body);
  else {
    // 本物は、決まった桁数（10 進なら 9 桁。はじめの組は余りの桁数）ごとに Integer.parseInt で読む。読めない組が例外の文面に出る
    const per = DIGITS_PER_INT[radix];
    const zeros = body.match(/^0*/)[0].length;
    const rest = t.slice(at + zeros);
    let p = 0, len = rest.length % per || per;
    while (p < rest.length) {
      const g = rest.slice(p, p + len);
      let n = 0;
      for (const c of g.toLowerCase()) {
        const d = parseInt(c, 36);
        if (Number.isNaN(d) || d >= radix) throw nfe(`For input string: "${g}"${radix === 10 ? '' : ` under radix ${radix}`}`);
        n = n * radix + d;
      }
      v = v * R ** BigInt(g.length) + BigInt(n);
      p += len;
      len = per;
    }
  }
  return make(i1 === 0 ? -v : v);
}
const DIGITS_PER_INT = [0, 0, 30, 19, 15, 13, 11, 11, 10, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 5];

/** 決まった底のミラー・ラビン法（3.3×10^24 までは確実。それより上も、合成数を素数と言うことは実際にはない） */
const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
function isPrime(n) {
  if (n < 2n) return false;
  for (const p of BASES) if (n % p === 0n) return n === p;
  let d = n - 1n, s = 0;
  while (d % 2n === 0n) { d /= 2n; s++; }
  return BASES.every((b) => {
    let x = powMod(b, d, n);
    if (x === 1n || x === n - 1n) return true;
    for (let i = 1; i < s; i++) { x = x * x % n; if (x === n - 1n) return true; }
    return false;
  });
}
function powMod(b, e, m) {
  let r = 1n % m;
  for (b = floorMod(b, m); e > 0n; e >>= 1n) { if (e & 1n) r = r * b % m; b = b * b % m; }
  return r;
}
function gcd(a, b) { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a; }
function inverse(a, m) {
  if (m <= 0n) throw arith('BigInteger: modulus not positive');
  if (m === 1n) return 0n;
  let [r0, r1, s0, s1] = [m, floorMod(a, m), 0n, 1n];
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  if (r0 !== 1n) throw arith('BigInteger not invertible.');
  return floorMod(s0, m);
}
function sqrt(x) {
  if (x < 0n) throw arith('Negative BigInteger');
  if (x < 2n) return x;
  let r = 1n << BigInt((bits(x) + 1) >> 1);
  for (;;) { const y = (r + x / r) >> 1n; if (y >= r) return r; r = y; }
}

/** 本物の hashCode：大きさの 32 ビットごとの組を上から 31 * h + 組 でまとめ、符号を掛ける */
export function bigHashCode(b) {
  let h = 0, m = abs(b.v);
  const parts = [];
  while (m) { parts.push(Number(m & 0xffffffffn)); m >>= 32n; }
  for (const p of parts.reverse()) h = (Math.imul(31, h) + p) | 0;
  return b.v < 0n ? -h | 0 : h;
}
export const bigCompare = (a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0);

const exact = (v, n, name) => { if (BigInt.asIntN(n, v) !== v) throw arith(`BigInteger out of ${name} range`); return v; };
const divisor = (b) => { if (b.v === 0n) throw arith('BigInteger divide by zero'); return b.v; };
const bitAt = (n) => { if (n < 0) throw arith('Negative bit address'); checkSize(n); return 1n << BigInt(n); };
const shift = (a, n) => {   // n > 0 なら左
  if (a.v === 0n) return ZERO;
  if (n === 0) return a;
  if (n > 0) checkSize(bitLength(a.v) + n);
  return make(n > 0 ? a.v << BigInt(n) : a.v >> BigInt(-n));
};

const BIG = (name, ret = 'BigInteger') => ({ params: [['BigInteger']], ret, name });
const NONE = (ret = 'BigInteger') => ({ params: [[]], ret });
const INT = (ret = 'BigInteger') => ({ params: [['int']], ret });
/** メソッド：受け取れる引数の形・戻り値の型（静的な検査が使う）と、計算 f(this, 引数) */
export const BIGINTEGER_METHODS = {
  add: { overloaded: true, ...BIG(), f: (a, b) => (b.v === 0n ? a : a.v === 0n ? b : make(a.v + b.v)) },
  subtract: { overloaded: true, ...BIG(), f: (a, b) => (b.v === 0n ? a : make(a.v - b.v)) },
  multiply: { overloaded: true, ...BIG(), f: (a, b) => { if (a.v !== 0n && b.v !== 0n) checkSize(bitLength(a.v) + bitLength(b.v)); return make(a.v * b.v); } },
  divide: { ...BIG(), f: (a, b) => make(a.v / divisor(b)) },
  remainder: { ...BIG(), f: (a, b) => make(a.v % divisor(b)) },
  mod: { ...BIG(), f: (a, m) => { if (m.v <= 0n) throw arith('BigInteger: modulus not positive'); return make(floorMod(a.v, m.v)); } },
  divideAndRemainder: { ...BIG('', 'BigInteger[]'), f: (a, b) => makeArray('BigInteger', [make(a.v / divisor(b)), make(a.v % b.v)]) },
  pow: { ...INT(), f: (a, n) => {
    if (n < 0) throw arith('Negative exponent');
    if (a.v === 0n) return n === 0 ? ONE : a;
    if (abs(a.v) !== 1n) checkSize((bits(abs(a.v)) - 1) * n);
    return n === 0 ? ONE : make(a.v ** BigInt(n));
  } },
  modPow: { params: [['BigInteger', 'BigInteger']], ret: 'BigInteger', f: (a, e, m) => {
    if (m.v <= 0n) throw arith('BigInteger: modulus not positive');
    return make(e.v < 0n ? powMod(inverse(a.v, m.v), -e.v, m.v) : powMod(a.v, e.v, m.v));
  } },
  modInverse: { ...BIG(), f: (a, m) => make(inverse(a.v, m.v)) },
  gcd: { ...BIG(), f: (a, b) => make(gcd(a.v, b.v)) },
  sqrt: { ...NONE(), f: (a) => make(sqrt(a.v)) },
  abs: { ...NONE(), f: (a) => (a.v >= 0n ? a : make(-a.v)) },
  negate: { ...NONE(), f: (a) => make(-a.v) },
  signum: { ...NONE('int'), f: (a) => (a.v > 0n ? 1 : a.v < 0n ? -1 : 0) },
  max: { ...BIG(), f: (a, b) => (a.v > b.v ? a : b) },
  min: { ...BIG(), f: (a, b) => (a.v < b.v ? a : b) },
  compareTo: { ...BIG('', 'int'), f: bigCompare },
  equals: { params: [['Object']], ret: 'boolean', f: (a, b) => isBigInteger(b) && a.v === b.v },
  hashCode: { ...NONE('int'), f: bigHashCode },
  toString: { overloaded: true, params: [[], ['int']], ret: 'String', f: (a, r = 10) => makeString(a.v.toString(r < 2 || r > 36 ? 10 : r)) },
  intValue: { ...NONE('int'), f: (a) => Number(BigInt.asIntN(32, a.v)) },
  longValue: { ...NONE('long'), f: (a) => BigInt.asIntN(64, a.v) },
  doubleValue: { ...NONE('double'), f: (a) => makeDouble(Number(a.v)) },
  intValueExact: { ...NONE('int'), f: (a) => Number(exact(a.v, 32, 'int')) },
  longValueExact: { ...NONE('long'), f: (a) => exact(a.v, 64, 'long') },
  isProbablePrime: { ...INT('boolean'), f: (a, certainty) => (certainty <= 0 ? true : isPrime(abs(a.v))) },
  nextProbablePrime: { ...NONE(), f: (a) => {
    if (a.v < 0n) throw arith(`start < 0: ${a.v}`);
    let n = a.v + 1n;
    while (!isPrime(n)) n++;
    return make(n);
  } },
  bitLength: { overloaded: true, ...NONE('int'), f: (a) => bitLength(a.v) },
  bitCount: { ...NONE('int'), f: (a) => { let n = 0; for (const c of (a.v < 0n ? -a.v - 1n : a.v).toString(2)) if (c === '1') n++; return n; } },
  testBit: { ...INT('boolean'), f: (a, n) => { if (n < 0) throw arith('Negative bit address'); return ((a.v >> BigInt(n)) & 1n) === 1n; } },
  setBit: { ...INT(), f: (a, n) => make(a.v | bitAt(n)) },
  clearBit: { ...INT(), f: (a, n) => make(a.v & ~bitAt(n)) },
  flipBit: { ...INT(), f: (a, n) => make(a.v ^ bitAt(n)) },
  shiftLeft: { overloaded: true, ...INT(), f: (a, n) => shift(a, n) },
  shiftRight: { ...INT(), f: (a, n) => shift(a, -n) },
  and: { ...BIG(), f: (a, b) => make(a.v & b.v) },
  or: { ...BIG(), f: (a, b) => make(a.v | b.v) },
  xor: { ...BIG(), f: (a, b) => make(a.v ^ b.v) },
  not: { ...NONE(), f: (a) => make(~a.v) },
};

/** BigInteger の値のメソッドを呼ぶ。表にないものは undefined */
export function callBigIntegerMethod(a, name, args) {
  const m = Object.hasOwn(BIGINTEGER_METHODS, name) ? BIGINTEGER_METHODS[name] : null;
  if (!m) return undefined;
  const ps = m.params.find(p => p.length === args.length) ?? [];
  const xs = args.map((x, i) => {
    if (ps[i] === 'BigInteger' && x === null) throw new JavaError('NullPointerException', null);
    return ps[i] === 'int' ? num(x) : x;
  });
  return m.f(a, ...xs);
}

/** BigInteger.ZERO・BigInteger.valueOf(5) */
export const BIGINTEGER_STATIC = {
  ZERO, ONE, TWO: SMALL.get(2n), TEN: SMALL.get(10n),
  valueOf: ([x]) => valueOf(typeof x === 'bigint' ? x : BigInt(num(x))),
};
