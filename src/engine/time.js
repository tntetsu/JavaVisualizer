/**
 * time.js — java.time の日付と時刻（ADR-038）
 *
 * LocalDate・LocalTime・LocalDateTime・Period・Duration・DateTimeFormatter の値は JTime（values.js。不変。{ kind, d: 中身, text: toString() }）。
 * DayOfWeek・Month・ChronoUnit は組み込みの enum（objects.js の TIME_ENUMS）。
 * クラスごとの表 TIME は、静的な検査（引数の形 params・戻り値の型 ret か rets、本物では private のコンストラクタ ctor とフィールド hidden）と評価器（計算 f）が一緒に使う。
 */
import { JavaError, JTime, isTime, makeString, makeArray, num } from './values.js';
import { DayOfWeekClass, MonthClass, ChronoUnitClass } from './objects.js';

export { isTime };

const dte = (msg) => new JavaError('DateTimeException', msg);
const unsupportedUnit = (u) => new JavaError('UnsupportedTemporalTypeException', `Unsupported unit: ${unitText(u)}`);
const unsupportedField = (f) => new JavaError('UnsupportedTemporalTypeException', `Unsupported field: ${f}`);
const arith = (msg) => new JavaError('ArithmeticException', msg);
const npe = (msg = null) => new JavaError('NullPointerException', msg);

const pad = (n, w) => String(n).padStart(w, '0');
const fdiv = (a, b) => Math.floor(a / b);
const fmod = (a, b) => a - b * Math.floor(a / b);
const long = (x) => {
  const v = typeof x === 'bigint' ? x : BigInt(x);
  if (BigInt.asIntN(64, v) !== v) throw arith('long overflow');
  return v;
};
/** 負でも 0 の方へ切り捨てる割り算（-0 にしない） */
const tdiv = (a, b) => Math.trunc(a / b) + 0;

// ── enum ─────────────────────────────────────────────────────────────────────

const constant = (cls, i) => cls.constants[i];
const dow = (n) => constant(DayOfWeekClass, n - 1);   // 1＝月曜
const month = (n) => constant(MonthClass, n - 1);
const ord = (e) => e.__enum.ordinal;
const nameOf = (e) => e.__enum.name;
const title = (s) => s[0] + s.slice(1).toLowerCase();
/** ChronoUnit の toString()（DAYS は Days、HALF_DAYS は HalfDays） */
const unitText = (u) => nameOf(u).split('_').map(title).join('');
/** java.time の enum の toString()（ChronoUnit だけ、名前と違う） */
export const timeEnumText = (e) => (e.cls === ChronoUnitClass ? unitText(e) : nameOf(e));

const NANOS = { NANOS: 1n, MICROS: 1000n, MILLIS: 1000000n, SECONDS: 1000000000n, MINUTES: 60000000000n, HOURS: 3600000000000n, HALF_DAYS: 43200000000000n };
const DAY_NANOS = 86400000000000n;
const MONTHS = { MONTHS: 1, YEARS: 12, DECADES: 120, CENTURIES: 1200, MILLENNIA: 12000 };

// ── 値の範囲の検査 ────────────────────────────────────────────────────────────

const RANGE = {
  Year: [-999999999, 999999999], YearOfEra: [1, 1000000000, '999999999/1000000000'], MonthOfYear: [1, 12], DayOfMonth: [1, 31, '28/31'], DayOfYear: [1, 366, '365/366'],
  Era: [0, 1], DayOfWeek: [1, 7], EpochDay: [-365243219162, 365241780471], AmPmOfDay: [0, 1], HourOfDay: [0, 23], HourOfAmPm: [0, 11], ClockHourOfAmPm: [1, 12], ClockHourOfDay: [1, 24],
  MinuteOfHour: [0, 59], SecondOfMinute: [0, 59], SecondOfDay: [0, 86399], NanoOfSecond: [0, 999999999],
};
function valid(field, v) {
  const [lo, hi, text] = RANGE[field];
  if (v < lo || v > hi) throw dte(`Invalid value for ${field} (valid values ${lo} - ${text ?? hi}): ${v}`);
  return v;
}

// ── LocalDate ────────────────────────────────────────────────────────────────

const isLeap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const monthLen = (y, m) => (m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);
const yearText = (y) => (Math.abs(y) < 1000 ? (y < 0 ? '-' : '') + pad(Math.abs(y), 4) : (y > 9999 ? '+' : '') + y);

const mkDate = (y, m, d) => new JTime('LocalDate', { y, m, d }, `${yearText(y)}-${pad(m, 2)}-${pad(d, 2)}`);
function dateOf(y, m, d) {
  valid('Year', y); valid('MonthOfYear', m); valid('DayOfMonth', d);
  if (d > monthLen(y, m)) throw dte(d === 29 ? `Invalid date 'February 29' as '${y}' is not a leap year` : `Invalid date '${nameOf(month(m))} ${d}'`);
  return mkDate(y, m, d);
}
/** その月にない日は、月の最後の日にする（1 月 31 日の 1 か月後は 2 月 28 日） */
const clampDate = (y, m, d) => mkDate(valid('Year', y), m, Math.min(d, monthLen(y, m)));
function epochDay({ d: { y, m, d } }) {
  let t = 365 * y + (y >= 0 ? fdiv(y + 3, 4) - fdiv(y + 99, 100) + fdiv(y + 399, 400) : -(tdiv(y, -4) - tdiv(y, -100) + tdiv(y, -400)));
  t += fdiv(367 * m - 362, 12) + d - 1;
  if (m > 2) t -= isLeap(y) ? 1 : 2;
  return t - 719528;
}
function ofEpochDay(n) {
  valid('EpochDay', n);
  // 3 月 1 日を年の始まりと数えて求める（うるう日が年の最後に来る）
  const z = n + 719468, era = fdiv(z, 146097), doe = z - era * 146097;
  const yoe = fdiv(doe - fdiv(doe, 1460) + fdiv(doe, 36524) - fdiv(doe, 146096), 365);
  const doy = doe - (365 * yoe + fdiv(yoe, 4) - fdiv(yoe, 100)), mp = fdiv(5 * doy + 2, 153);
  const m = mp < 10 ? mp + 3 : mp - 9;
  return mkDate(yoe + era * 400 + (m <= 2 ? 1 : 0), m, doy - fdiv(153 * mp + 2, 5) + 1);
}
const dayOfYear = (x) => epochDay(x) - epochDay(mkDate(x.d.y, 1, 1)) + 1;
function ofYearDay(y, n) {
  valid('Year', y); valid('DayOfYear', n);
  if (n === 366 && !isLeap(y)) throw dte(`Invalid date 'DayOfYear 366' as '${y}' is not a leap year`);
  return ofEpochDay(epochDay(mkDate(y, 1, 1)) + n - 1);
}
const plusDays = (x, n) => (n === 0 ? x : ofEpochDay(epochDay(x) + n));
const totalMonths = (x) => x.d.y * 12 + x.d.m - 1;
function plusMonths(x, n) {
  if (n === 0) return x;
  const t = totalMonths(x) + n;
  return clampDate(fdiv(t, 12), fmod(t, 12) + 1, x.d.d);
}
const plusYears = (x, n) => (n === 0 ? x : clampDate(x.d.y + n, x.d.m, x.d.d));
const cmpDate = (a, b) => a.d.y - b.d.y || a.d.m - b.d.m || a.d.d - b.d.d;

function dateUntil(a, b) {
  let t = totalMonths(b) - totalMonths(a), days = b.d.d - a.d.d;
  if (t > 0 && days < 0) { t--; days = epochDay(b) - epochDay(plusMonths(a, t)); } else if (t < 0 && days > 0) { t++; days -= monthLen(b.d.y, b.d.m); }
  return mkPeriod(tdiv(t, 12), (t % 12) + 0, days);
}
function dateUntilUnit(a, b, unit) {
  const u = nameOf(unit);
  if (u === 'DAYS' || u === 'WEEKS') return long(tdiv(epochDay(b) - epochDay(a), u === 'DAYS' ? 1 : 7));
  if (MONTHS[u]) return long(tdiv(tdiv(totalMonths(b) * 32 + b.d.d - (totalMonths(a) * 32 + a.d.d), 32), MONTHS[u]));
  if (u === 'ERAS') return long((b.d.y >= 1 ? 1 : 0) - (a.d.y >= 1 ? 1 : 0));
  throw unsupportedUnit(unit);
}
function datePlus(x, n, unit) {
  const u = nameOf(unit);
  if (u === 'DAYS') return plusDays(x, n);
  if (u === 'WEEKS') return plusDays(x, n * 7);
  if (u === 'MONTHS') return plusMonths(x, n);
  if (MONTHS[u]) return plusYears(x, n * MONTHS[u] / 12);
  if (u === 'ERAS') {   // 紀元前と紀元後を入れ替える
    const era = x.d.y >= 1 ? 1 : 0;
    return valid('Era', era + n) === era ? x : clampDate(1 - x.d.y, x.d.m, x.d.d);
  }
  throw unsupportedUnit(unit);
}

// ── LocalTime ────────────────────────────────────────────────────────────────

const mkTime = (h, mi, s, n) => {
  let t = `${pad(h, 2)}:${pad(mi, 2)}`;
  if (s > 0 || n > 0) t += `:${pad(s, 2)}`;
  if (n > 0) t += `.${n % 1000000 === 0 ? pad(n / 1000000, 3) : n % 1000 === 0 ? pad(n / 1000, 6) : pad(n, 9)}`;
  return new JTime('LocalTime', { h, mi, s, n }, t);
};
const timeOf = (h, mi = 0, s = 0, n = 0) => { valid('HourOfDay', h); valid('MinuteOfHour', mi); valid('SecondOfMinute', s); valid('NanoOfSecond', n); return mkTime(h, mi, s, n); };
const secondOfDay = (t) => t.d.h * 3600 + t.d.mi * 60 + t.d.s;
const nanoOfDay = (t) => BigInt(secondOfDay(t)) * 1000000000n + BigInt(t.d.n);
function ofNanoOfDay(x) {
  const s = Number(x / 1000000000n);
  return mkTime(fdiv(s, 3600), fdiv(s, 60) % 60, s % 60, Number(x % 1000000000n));
}
const bmod = (a, b) => ((a % b) + b) % b;
const timePlus = (t, nanos) => ofNanoOfDay(bmod(nanoOfDay(t) + nanos, DAY_NANOS));
const sign = (x) => (x < 0 ? -1 : x > 0 ? 1 : 0);
const cmpTime = (a, b) => sign(a.d.h - b.d.h) || sign(a.d.mi - b.d.mi) || sign(a.d.s - b.d.s) || sign(a.d.n - b.d.n);
const MIDNIGHT = mkTime(0, 0, 0, 0), NOON = mkTime(12, 0, 0, 0), TIME_MAX = mkTime(23, 59, 59, 999999999);

// ── LocalDateTime ────────────────────────────────────────────────────────────

const mkDT = (date, time) => new JTime('LocalDateTime', { date, time }, `${date.text}T${time.text}`);
const cmpDT = (a, b) => cmpDate(a.d.date, b.d.date) || cmpTime(a.d.time, b.d.time);
const totalNanos = (x) => BigInt(epochDay(x.d.date)) * DAY_NANOS + nanoOfDay(x.d.time);
function dtPlus(x, nanos) {
  const t = totalNanos(x) + nanos, r = bmod(t, DAY_NANOS);
  return mkDT(ofEpochDay(Number((t - r) / DAY_NANOS)), ofNanoOfDay(r));
}
const isTimeUnit = (u) => NANOS[nameOf(u)] !== undefined;

// ── Period・Duration ─────────────────────────────────────────────────────────

const int = (x) => { if ((x | 0) !== x) throw arith('integer overflow'); return x; };
const mkPeriod = (y, m, d) => new JTime('Period', { y: int(y), m: int(m), d: int(d) }, y === 0 && m === 0 && d === 0 ? 'P0D' : `P${y ? `${y}Y` : ''}${m ? `${m}M` : ''}${d ? `${d}D` : ''}`);
const G = 1000000000n;
/** 長さを合計のナノ秒から作る（s は負の向きに切り捨てた秒、n は 0 以上のナノ秒） */
function mkDuration(total) {
  const nn = bmod(total, G), s = long((total - nn) / G), n = Number(nn);
  const neg = s < 0n && n > 0, eff = neg ? s + 1n : s;
  const h = eff / 3600n, mi = (eff % 3600n) / 60n, sec = eff % 60n;
  let t = `PT${h ? `${h}H` : ''}${mi ? `${mi}M` : ''}`;
  if (sec !== 0n || n > 0 || t === 'PT') t += `${neg && sec === 0n ? '-0' : sec}${n > 0 ? `.${pad(neg ? 1000000000 - n : n, 9).replace(/0+$/, '')}` : ''}S`;
  return new JTime('Duration', { s, n }, t);
}
const nanosOf = (x) => x.d.s * G + BigInt(x.d.n);

// ── 値の変換と計算（クラスをまたぐもの） ───────────────────────────────────────

/** LocalDate.from(値) など。変換できなければ本物と同じ例外 */
function from(kind, x) {
  if (x === null) throw npe('temporal');
  if (x.kind === kind) return x;
  if (x.kind === 'LocalDateTime' && kind !== 'LocalDateTime') return kind === 'LocalDate' ? x.d.date : x.d.time;
  throw dte(`Unable to obtain ${kind} from TemporalAccessor: ${x.text} of type java.time.${x.kind}`);
}
/** a から b までを、単位 unit で数える（a.until(b, unit)・unit.between(a, b)） */
function untilUnit(a, b, unit) {
  if (unit === null) throw npe('unit');
  const e = from(a.kind, b);
  if (a.kind === 'LocalDate') return dateUntilUnit(a, e, unit);
  if (isTimeUnit(unit)) return long((a.kind === 'LocalTime' ? nanoOfDay(e) - nanoOfDay(a) : totalNanos(e) - totalNanos(a)) / NANOS[nameOf(unit)]);
  if (a.kind === 'LocalTime') throw unsupportedUnit(unit);
  let d = e.d.date;
  const c = cmpDate(d, a.d.date), t = cmpTime(e.d.time, a.d.time);
  if (c > 0 && t < 0) d = plusDays(d, -1); else if (c < 0 && t > 0) d = plusDays(d, 1);
  return dateUntilUnit(a.d.date, d, unit);
}
/** x.plus(n, unit) */
function plusUnit(x, n, unit) {
  if (unit === null) throw npe('unit');
  if (x.kind === 'LocalDate') return datePlus(x, n, unit);
  if (x.kind === 'LocalDateTime' && nameOf(unit) === 'HALF_DAYS') {
    // 本物（JDK 21）は n / 256 日と n % 256 個の 12 時間を足す（256 以上では半日の n 倍にならない。本物の結果に合わせる）
    return dtPlus(x, BigInt(tdiv(n, 256)) * DAY_NANOS + BigInt(n % 256) * NANOS.HALF_DAYS);
  }
  if (isTimeUnit(unit)) return (x.kind === 'LocalTime' ? timePlus : dtPlus)(x, BigInt(n) * NANOS[nameOf(unit)]);
  if (x.kind === 'LocalTime') throw unsupportedUnit(unit);
  return mkDT(datePlus(x.d.date, n, unit), x.d.time);
}
const unit = (name) => ChronoUnitClass.constants.find(c => nameOf(c) === name);
/** x.plus(Period か Duration)。k が -1 なら引く */
function plusAmount(x, a, k) {
  if (a === null) throw npe('amountToAdd');
  if (a.kind === 'Duration') {
    if (nanosOf(a) === 0n) return x;
    if (x.kind === 'LocalDate') throw unsupportedUnit(unit(a.d.s !== 0n ? 'SECONDS' : 'NANOS'));
    return (x.kind === 'LocalTime' ? timePlus : dtPlus)(x, BigInt(k) * nanosOf(a));
  }
  const t = a.d.y * 12 + a.d.m;
  let r = x;
  if (t !== 0) r = plusUnit(r, k * t, unit(a.d.m === 0 && x.kind === 'LocalTime' ? 'YEARS' : 'MONTHS'));
  if (a.d.d !== 0) r = plusUnit(r, k * a.d.d, unit('DAYS'));
  return r;
}
const hash32 = (x) => Number(BigInt.asIntN(32, x));
const rotl = (x, k) => (x << k) | (x >>> (32 - k));
const longHash = (v) => hash32(v ^ (BigInt.asUintN(64, v) >> 32n));
/** hashCode()（本物と同じ値。HashMap・HashSet の並びに使う） */
export function timeHashCode({ kind, d, text }) {
  switch (kind) {
    case 'LocalDate': return (d.y & 0xfffff800) ^ ((d.y << 11) + (d.m << 6) + d.d);
    case 'LocalTime': return longHash(nanoOfDay({ d }));
    case 'LocalDateTime': return timeHashCode(d.date) ^ timeHashCode(d.time);
    case 'Period': return (d.y + rotl(d.m, 8) + rotl(d.d, 16)) | 0;
    case 'Duration': return (longHash(d.s) + 51 * d.n) | 0;
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}
export const timeEquals = (a, b) => a === b || (isTime(b) && a.kind === b.kind && a.kind !== 'DateTimeFormatter' && a.text === b.text);
const COMPARE = { LocalDate: cmpDate, LocalTime: cmpTime, LocalDateTime: cmpDT, Duration: (a, b) => (a.d.s < b.d.s ? -1 : a.d.s > b.d.s ? 1 : a.d.n - b.d.n) };
/** 自然な順の比べ方（Period・DateTimeFormatter は Comparable でないので undefined） */
export const timeCompare = (a, b) => (a.kind === b.kind ? COMPARE[a.kind]?.(a, b) : undefined);

// ── DateTimeFormatter ────────────────────────────────────────────────────────

const LETTERS = { u: 'Year', y: 'YearOfEra', M: 'MonthOfYear', L: 'MonthOfYear', d: 'DayOfMonth', D: 'DayOfYear', E: 'DayOfWeek', a: 'AmPmOfDay',
  H: 'HourOfDay', h: 'ClockHourOfAmPm', K: 'HourOfAmPm', k: 'ClockHourOfDay', m: 'MinuteOfHour', s: 'SecondOfMinute', S: 'NanoOfSecond' };
/** 本物にはあるが、まだ対応していない文字 */
const LATER = /[ABGNQVWXYZOceFgnpqvwxz]/;

/** 部品の列に、数の部品を足す（すぐ前が数なら、桁数を分け合う。yyyyMMdd を読むため） */
function addNumber(parts, p) {
  const last = parts.active === undefined ? null : parts[parts.active];
  if (last && p.min === p.max && p.sign === 'NOT_NEGATIVE') { last.next = (last.next > 0 ? last.next : 0) + p.max; parts.push({ ...p, next: -1 }); return; }
  if (last) last.next = -1;   // 決まった桁数で読む
  parts.active = parts.push({ ...p, next: 0 }) - 1;
}
const add = (parts, p) => { parts.active = undefined; parts.push(p); };
const N = (field, min, max = min, sign = 'NOT_NEGATIVE') => ({ t: 'num', field, min, max, sign });

function parsePattern(pattern, ctx) {
  const parts = [];
  const iae = (msg) => new JavaError('IllegalArgumentException', msg);
  let open = 0;
  for (let i = 0; i < pattern.length;) {
    const c = pattern[i];
    if (/[A-Za-z]/.test(c)) {
      let k = 1;
      while (pattern[i + k] === c) k++;
      i += k;
      if (LATER.test(c)) ctx.unsupported(`DateTimeFormatter の書式の文字 ${c}`, `DateTimeFormatter pattern letter '${c}'`);
      const f = LETTERS[c];
      if (!f) throw iae(`Unknown pattern letter: ${c}`);
      const many = () => iae(`Too many pattern letters: ${c}`);
      if (c === 'u' || c === 'y') addNumber(parts, k === 2 ? { ...N(f, 2), base: 2000 } : N(f, k, 19, k < 4 ? 'NORMAL' : 'EXCEEDS_PAD'));
      else if ((/[ML]/.test(c) && k > 2) || c === 'E' || c === 'a') {
        if (k > 5 || (c === 'a' && k > 1)) throw many();
        add(parts, { t: 'text', field: f, style: k === 4 ? 'FULL' : k === 5 ? 'NARROW' : 'SHORT' });
      } else if (c === 'S') { if (k > 9) throw iae(`Minimum width must be from 0 to 9 inclusive but was ${k}`); addNumber(parts, { ...N(f, k), frac: true }); } else if (k === 1) addNumber(parts, N(f, 1, 19, 'NORMAL'));
      else if (k === 2 || (c === 'D' && k === 3)) addNumber(parts, c === 'D' ? N(f, k, 3) : N(f, k));
      else throw many();
    } else if (c === "'") {
      let s = '', j = i + 1;
      for (; j < pattern.length; j++) {
        if (pattern[j] !== "'") s += pattern[j];
        else if (pattern[j + 1] === "'") { s += "'"; j++; } else break;
      }
      if (j >= pattern.length) throw iae(`Pattern ends with an incomplete string literal: ${pattern}`);
      add(parts, { t: 'lit', s: s === '' ? "'" : s });
      i = j + 1;
    } else if (c === '[') { open++; add(parts, { t: 'open' }); i++; } else if (c === ']') {
      if (!open) throw iae('Pattern invalid as it contains ] without previous [');
      open--; add(parts, { t: 'close' }); i++;
    } else if (/[{}#]/.test(c)) throw iae(`Pattern includes reserved character: '${c}'`);
    else { add(parts, { t: 'lit', s: c }); i++; }
  }
  while (open--) add(parts, { t: 'close' });
  return parts;
}
const mkFormatter = (parts, strict, text) => new JTime('DateTimeFormatter', { parts, strict }, text);
const YMD = [{ ...N('Year', 4, 10, 'EXCEEDS_PAD'), next: 0 }, { t: 'lit', s: '-' }, { ...N('MonthOfYear', 2), next: 0 }, { t: 'lit', s: '-' }, { ...N('DayOfMonth', 2), next: 0 }];
const HMS = [{ ...N('HourOfDay', 2), next: 0 }, { t: 'lit', s: ':' }, { ...N('MinuteOfHour', 2), next: 0 }, { t: 'open' }, { t: 'lit', s: ':' }, { ...N('SecondOfMinute', 2), next: 0 },
  { t: 'open' }, { t: 'point' }, { t: 'close' }, { t: 'close' }];
const ISO = {
  LocalDate: mkFormatter(YMD, true, 'ISO_LOCAL_DATE'), LocalTime: mkFormatter(HMS, true, 'ISO_LOCAL_TIME'),
  LocalDateTime: mkFormatter([...YMD, { t: 'lit', s: 'T' }, ...HMS], true, 'ISO_LOCAL_DATE_TIME'),
};

/** 値 x の、フィールド f の数。持っていなければ undefined */
function fieldOf(x, f) {
  const date = x.kind === 'LocalDate' ? x : x.kind === 'LocalDateTime' ? x.d.date : null;
  const time = x.kind === 'LocalTime' ? x : x.kind === 'LocalDateTime' ? x.d.time : null;
  if (date) {
    switch (f) {
      case 'Year': return date.d.y;
      case 'YearOfEra': return date.d.y >= 1 ? date.d.y : 1 - date.d.y;
      case 'MonthOfYear': return date.d.m;
      case 'DayOfMonth': return date.d.d;
      case 'DayOfYear': return dayOfYear(date);
      case 'DayOfWeek': return fmod(epochDay(date) + 3, 7) + 1;
    }
  }
  if (time) {
    const { h, mi, s, n } = time.d;
    switch (f) {
      case 'HourOfDay': return h;
      case 'HourOfAmPm': return h % 12;
      case 'ClockHourOfAmPm': return h % 12 || 12;
      case 'ClockHourOfDay': return h || 24;
      case 'AmPmOfDay': return h < 12 ? 0 : 1;
      case 'MinuteOfHour': return mi;
      case 'SecondOfMinute': return s;
      case 'NanoOfSecond': return n;
    }
  }
  return undefined;
}
/** 月・曜日・午前午後の名前（英語。本物は実行する機械の言語で変わる） */
const names = ({ field, style }) => (field === 'AmPmOfDay' ? ['AM', 'PM'] : (field === 'MonthOfYear' ? MonthClass : DayOfWeekClass).constants
  .map(c => title(nameOf(c))).map(s => (style === 'FULL' ? s : s.slice(0, style === 'SHORT' ? 3 : 1))));
const firstOf = (field) => (field === 'AmPmOfDay' ? 0 : 1);

function formatTime(x, fmt) {
  if (fmt === null) throw npe('formatter');
  const out = [''];   // [ ] の中は、書けないフィールドがあれば丸ごと書かない
  let skip = 0;
  for (const p of fmt.d.parts) {
    if (p.t === 'open') { if (skip) skip++; else out.push(''); continue; }
    if (p.t === 'close') { if (skip && --skip) continue; const s = out.pop(); out[out.length - 1] += s; continue; }
    if (skip) continue;
    if (p.t === 'lit') { out[out.length - 1] += p.s; continue; }
    const field = p.t === 'point' ? 'NanoOfSecond' : p.field, v = fieldOf(x, field);
    if (v === undefined) {
      if (out.length > 1) { out[out.length - 1] = ''; skip = 1; continue; }
      throw unsupportedField(field);
    }
    out[out.length - 1] += p.t === 'point' ? (v ? `.${pad(v, 9).replace(/0+$/, '')}` : '') : p.t === 'text' ? names(p)[v - firstOf(field)] : formatNumber(p, v);
  }
  return out[0];
}
function formatNumber(p, v) {
  if (p.frac) return pad(v, 9).slice(0, p.max);
  if (p.base) return pad(Math.abs(v) % 100, 2);
  const s = String(Math.abs(v)), cannot = (why) => dte(`Field ${p.field} cannot be printed as the value ${v} ${why}`);
  if (s.length > p.max) throw cannot(`exceeds the maximum print width of ${p.max}`);
  return (v < 0 ? '-' : p.sign === 'EXCEEDS_PAD' && s.length > p.min ? '+' : '') + s.padStart(p.min, '0');
}

/** 文字列 s を書式で読み、フィールドの表と、読み終わった位置（誤りなら { bad: 位置 }）を返す */
function readFields(s, { parts }) {
  let fields = {}, pos = 0;
  const saved = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.t === 'open') { saved.push({ pos, fields: { ...fields } }); continue; }
    if (p.t === 'close') { saved.pop(); continue; }
    const r = p.t === 'lit' ? (s.startsWith(p.s, pos) || (parts === ISO.LocalDateTime.d.parts && p.s === 'T' && s[pos] === 't') ? { end: pos + p.s.length } : { bad: pos })
      : p.t === 'text' ? readText(s, pos, p) : p.t === 'point' ? readPoint(s, pos) : p.frac ? readFraction(s, pos, p) : readNumber(s, pos, p);
    if (r.bad !== undefined) {
      if (!saved.length) return r;
      ({ pos, fields } = saved.pop());   // [ ] の中が読めなければ、[ の前に戻って ] の先へ
      for (let depth = 1; depth; ) { i++; if (parts[i].t === 'open') depth++; if (parts[i].t === 'close') depth--; }
      continue;
    }
    if (r.v !== undefined) {
      const f = r.field ?? p.field;
      if (fields[f] !== undefined && fields[f] !== r.v) return { bad: pos };
      fields[f] = r.v;
    }
    pos = r.end;
  }
  return { fields, end: pos };
}
function readText(s, pos, p) {
  if (p.style === 'NARROW') return { bad: pos };
  const i = names(p).findIndex(x => s.startsWith(x, pos));
  return i < 0 ? { bad: pos } : { v: i + firstOf(p.field), end: pos + names(p)[i].length };
}
function readPoint(s, pos) {
  if (s[pos] !== '.') return { end: pos };
  const digits = s.slice(pos + 1).match(/^\d{0,9}/)[0];
  return { field: 'NanoOfSecond', v: Number(digits.padEnd(9, '0')), end: pos + 1 + digits.length };
}
function readFraction(s, pos, p) {
  const digits = s.slice(pos, pos + p.max);
  return /^\d+$/.test(digits) && digits.length === p.max ? { v: Number(digits.padEnd(9, '0')), end: pos + p.max } : { bad: pos };
}
function readNumber(s, pos, p) {
  if (pos === s.length) return { bad: pos };
  const c = s[pos], signed = p.sign === 'EXCEEDS_PAD' || (p.sign === 'NORMAL' && c === '-');
  if ((c === '+' || c === '-') && !signed) return { bad: pos };
  const start = c === '+' || c === '-' ? pos + 1 : pos;
  if (start + p.min > s.length) return { bad: start };
  const run = s.slice(start).match(/^\d*/)[0].length;
  const next = Math.max(p.next, 0);
  let len = Math.min(run, p.max + next);
  if (next) len = Math.min(run, Math.max(p.min, len - next));   // 後ろに続く数の桁を残す
  if (len < p.min) return { bad: start };
  let v = Number(s.slice(start, start + len));
  if (c === '-') { if (v === 0) return { bad: start - 1 }; v = -v; } else if (p.sign === 'EXCEEDS_PAD') {
    if (c === '+' ? len <= p.min : len > p.min) return { bad: c === '+' ? start - 1 : start };
  }
  return { v: p.base ? p.base + v : v, end: start + len };
}

/** 読んだフィールドから、日付と時刻を決める（ISO の書式は厳しく、ofPattern は 2 月 30 日を月末にするなど緩めに。本物と同じ） */
function resolve(f, strict) {
  let date = null, time = null;
  if (f.YearOfEra !== undefined) { valid('YearOfEra', f.YearOfEra); f.Year ??= f.YearOfEra; delete f.YearOfEra; }
  if (f.Year !== undefined && f.MonthOfYear !== undefined && f.DayOfMonth !== undefined) {
    const { Year: y, MonthOfYear: m, DayOfMonth: d } = f;
    valid('Year', y); valid('MonthOfYear', m); valid('DayOfMonth', d);
    date = strict ? dateOf(y, m, d) : clampDate(y, m, d);
    delete f.Year; delete f.MonthOfYear; delete f.DayOfMonth;
  } else if (f.Year !== undefined && f.DayOfYear !== undefined) { date = ofYearDay(f.Year, f.DayOfYear); delete f.Year; delete f.DayOfYear; }
  if (f.ClockHourOfDay !== undefined) { f.HourOfDay = (strict || f.ClockHourOfDay ? valid('ClockHourOfDay', f.ClockHourOfDay) : 0) % 24; delete f.ClockHourOfDay; }
  if (f.ClockHourOfAmPm !== undefined) { f.HourOfAmPm = (strict || f.ClockHourOfAmPm ? valid('ClockHourOfAmPm', f.ClockHourOfAmPm) : 0) % 12; delete f.ClockHourOfAmPm; }
  if (f.AmPmOfDay !== undefined && f.HourOfAmPm !== undefined) { f.HourOfDay = f.AmPmOfDay * 12 + valid('HourOfAmPm', f.HourOfAmPm); delete f.AmPmOfDay; delete f.HourOfAmPm; }
  const { HourOfDay: h, MinuteOfHour: mi, SecondOfMinute: s, NanoOfSecond: n } = f;
  let extra = 0;
  if (h !== undefined && !(mi === undefined && (s !== undefined || n !== undefined)) && !(s === undefined && n !== undefined)) {
    const midnight = !strict && h === 24 && !mi && !s && !n;
    if (midnight) extra = 1;
    time = midnight ? MIDNIGHT : timeOf(h, mi, s, n);
    for (const k of ['HourOfDay', 'MinuteOfHour', 'SecondOfMinute', 'NanoOfSecond']) delete f[k];
  } else for (const [k, v] of [['HourOfDay', h], ['MinuteOfHour', mi], ['SecondOfMinute', s], ['NanoOfSecond', n]]) if (v !== undefined) valid(k, v);
  if (date) {
    for (const k of Object.keys(f)) {
      const v = fieldOf(date, k);
      if (v !== undefined && v !== f[k]) throw dte(`Conflict found: Field ${k} ${v} differs from ${k} ${f[k]} derived from ${date.text}`);
      if (v !== undefined) delete f[k];
    }
    if (extra && time) date = plusDays(date, 1);
  }
  return { date, time };
}
function parseTime(kind, text, fmt = ISO[kind]) {
  if (text === null) throw npe('text');
  if (fmt === null) throw npe('formatter');
  const s = text.s, shown = s.length > 64 ? `${s.slice(0, 64)}...` : s;
  const fail = (why) => new JavaError('DateTimeParseException', `Text '${shown}' could not be parsed${why}`);
  const r = readFields(s, fmt.d);
  if (r.bad !== undefined) throw fail(` at index ${r.bad}`);
  if (r.end < s.length) throw fail(`, unparsed text found at index ${r.end}`);
  try {
    const { date, time } = resolve(r.fields, fmt.d.strict);
    if (kind === 'LocalDate' && date) return date;
    if (kind === 'LocalTime' && time) return time;
    if (kind === 'LocalDateTime' && date && time) return mkDT(date, time);
    const left = Object.entries(r.fields).map(([k, v]) => `${k}=${v}`).join(', ');
    const got = date || time ? ` resolved to ${[date?.text, time?.text].filter(Boolean).join('T')}` : '';
    throw dte(`Unable to obtain ${kind} from TemporalAccessor: {${left}},ISO${got} of type java.time.format.Parsed`);
  } catch (e) {
    if (e instanceof JavaError && e.cls === 'DateTimeException') throw fail(`: ${e.javaMessage}`);
    throw e;
  }
}

// ── 表（静的な検査と評価器が使う） ─────────────────────────────────────────────

/** 今の時刻（スレッドの仮の時計で眠った分も進める） */
function now(ctx) {
  const t = new Date(Date.now() + (ctx.clock?.() ?? 0));
  return mkDT(mkDate(t.getFullYear(), t.getMonth() + 1, t.getDate()), mkTime(t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds() * 1000000));
}
const M = (params, ret, f) => ({ params, ret, f });
const get = (ret, f) => M([[]], ret, f);
const S = (s) => makeString(s);
/** plusDays・minusDays のような、数を足す・引くメソッドの組 */
const plusMinus = (cls, table) => Object.fromEntries(Object.entries(table).flatMap(([k, f]) => [
  [`plus${k}`, M([['long']], cls, (x, n) => f(x, Number(n)))], [`minus${k}`, M([['long']], cls, (x, n) => f(x, -Number(n)))]]));
const common = (cls) => ({
  equals: M([['Object']], 'boolean', timeEquals), hashCode: get('int', timeHashCode), toString: get('String', (x) => S(x.text)),
});
/** 日付・時刻に共通のもの（plus・minus・until・format・比較） */
const temporal = (cls, other, cmp) => ({
  ...common(cls),
  plus: M([['TemporalAmount'], ['long', 'ChronoUnit']], cls, (x, n, u) => (u === undefined ? plusAmount(x, n, 1) : plusUnit(x, Number(n), u))),
  minus: M([['TemporalAmount'], ['long', 'ChronoUnit']], cls, (x, n, u) => (u === undefined ? plusAmount(x, n, -1) : plusUnit(x, -Number(n), u))),
  format: M([['DateTimeFormatter']], 'String', (x, f) => S(formatTime(x, f))),
  compareTo: M([[other]], 'int', (a, b) => cmp(a, b)),
  isBefore: M([[other]], 'boolean', (a, b) => cmp(a, b) < 0),
  isAfter: M([[other]], 'boolean', (a, b) => cmp(a, b) > 0),
});
const dateGetters = (d) => ({
  getYear: get('int', x => d(x).d.y), getMonthValue: get('int', x => d(x).d.m), getMonth: get('Month', x => month(d(x).d.m)),
  getDayOfMonth: get('int', x => d(x).d.d), getDayOfYear: get('int', x => dayOfYear(d(x))), getDayOfWeek: get('DayOfWeek', x => dow(fieldOf(d(x), 'DayOfWeek'))),
});
const dateWith = (cls, d, back) => ({
  withYear: M([['int']], cls, (x, n) => back(x, clampDate(valid('Year', n), d(x).d.m, d(x).d.d))),
  withMonth: M([['int']], cls, (x, n) => back(x, clampDate(d(x).d.y, valid('MonthOfYear', n), d(x).d.d))),
  withDayOfMonth: M([['int']], cls, (x, n) => back(x, dateOf(d(x).d.y, d(x).d.m, n))),
  withDayOfYear: M([['int']], cls, (x, n) => back(x, ofYearDay(d(x).d.y, n))),
});
const timeGetters = (t) => ({
  getHour: get('int', x => t(x).d.h), getMinute: get('int', x => t(x).d.mi), getSecond: get('int', x => t(x).d.s), getNano: get('int', x => t(x).d.n),
});
const timeWith = (cls, t, back) => ({
  withHour: M([['int']], cls, (x, n) => { const v = t(x).d; return back(x, timeOf(n, v.mi, v.s, v.n)); }),
  withMinute: M([['int']], cls, (x, n) => { const v = t(x).d; return back(x, timeOf(v.h, n, v.s, v.n)); }),
  withSecond: M([['int']], cls, (x, n) => { const v = t(x).d; return back(x, timeOf(v.h, v.mi, n, v.n)); }),
  withNano: M([['int']], cls, (x, n) => { const v = t(x).d; return back(x, timeOf(v.h, v.mi, v.s, n)); }),
  truncatedTo: M([['ChronoUnit']], cls, (x, u) => {
    const k = nameOf(u) === 'DAYS' ? DAY_NANOS : NANOS[nameOf(u)];
    if (!k) throw new JavaError('UnsupportedTemporalTypeException', 'Unit is too large to be used for truncation');
    return back(x, ofNanoOfDay(nanoOfDay(t(x)) / k * k));
  }),
});
const timeUnits = (cls, plus) => plusMinus(cls, Object.fromEntries([['Hours', 'HOURS'], ['Minutes', 'MINUTES'], ['Seconds', 'SECONDS'], ['Nanos', 'NANOS']]
  .map(([k, u]) => [k, (x, n) => plus(x, BigInt(n) * NANOS[u])])));
const onDate = (f) => (x, n) => mkDT(f(x.d.date, n), x.d.time);
const parse = (cls) => ({ params: [['String'], ['String', 'DateTimeFormatter']], ret: cls, f: ([s, f]) => parseTime(cls, s, f) });
const st = (params, ret, f) => ({ params, ret, f });
const self = (x) => x;
const mOf = (m) => (typeof m === 'number' ? valid('MonthOfYear', m) : ord(m) + 1);
const durUnits = { Days: DAY_NANOS, Hours: NANOS.HOURS, Minutes: NANOS.MINUTES, Seconds: G, Millis: NANOS.MILLIS, Nanos: 1n };
const enumStatic = (c) => ({
  values: st([[]], `${c.name}[]`, () => makeArray(c.name, c.constants)),
  valueOf: st([['String']], c.name, ([s]) => {
    if (s === null) throw npe('Name is null');
    const v = c.constants.find(k => nameOf(k) === s.s);
    if (!v) throw new JavaError('IllegalArgumentException', `No enum constant ${c.binaryName}.${s.s}`);
    return v;
  }),
});
const enumMethods = (c) => ({
  name: get('String', x => S(nameOf(x))), ordinal: get('int', ord), toString: get('String', x => S(timeEnumText(x))),
  compareTo: M([[c.name]], 'int', (a, b) => ord(a) - ord(b)), equals: M([['Object']], 'boolean', (a, b) => a === b),
});
/** 7 か 12 で一回りする enum（曜日・月）の plus・minus */
const cycle = (c, k) => ({
  getValue: get('int', x => ord(x) + 1),
  plus: M([['long']], c.name, (x, n) => constant(c, fmod(ord(x) + Number(BigInt(n) % BigInt(k)), k))),
  minus: M([['long']], c.name, (x, n) => constant(c, fmod(ord(x) - Number(BigInt(n) % BigInt(k)), k))),
});
const enumFields = (c) => Object.fromEntries(c.constants.map(k => [nameOf(k), [c.name, k]]));

export const TIME = {
  LocalDate: {
    pkg: 'java.time', ctor: ['int', 'int', 'int'],
    hidden: { year: 'getYear', month: 'getMonthValue', day: 'getDayOfMonth' },
    fields: { MIN: ['LocalDate', mkDate(-999999999, 1, 1)], MAX: ['LocalDate', mkDate(999999999, 12, 31)], EPOCH: ['LocalDate', mkDate(1970, 1, 1)] },
    statics: {
      of: st([['int', 'int', 'int'], ['int', 'Month', 'int']], 'LocalDate', ([y, m, d]) => dateOf(valid('Year', y), mOf(m), d)),
      ofYearDay: st([['int', 'int']], 'LocalDate', ([y, n]) => ofYearDay(y, n)),
      ofEpochDay: st([['long']], 'LocalDate', ([n]) => ofEpochDay(Number(n))),
      parse: parse('LocalDate'), now: st([[]], 'LocalDate', (_, ctx) => now(ctx).d.date),
    },
    methods: {
      ...temporal('LocalDate', 'ChronoLocalDate', cmpDate), ...dateGetters(self), ...dateWith('LocalDate', self, (_, d) => d),
      ...plusMinus('LocalDate', { Days: plusDays, Weeks: (x, n) => plusDays(x, n * 7), Months: plusMonths, Years: plusYears }),
      isEqual: M([['ChronoLocalDate']], 'boolean', (a, b) => cmpDate(a, b) === 0),
      isLeapYear: get('boolean', x => isLeap(x.d.y)), lengthOfMonth: get('int', x => monthLen(x.d.y, x.d.m)), lengthOfYear: get('int', x => (isLeap(x.d.y) ? 366 : 365)),
      toEpochDay: get('long', x => BigInt(epochDay(x))),
      until: { params: [['ChronoLocalDate'], ['Temporal', 'ChronoUnit']], rets: ['Period', 'long'], f: (a, b, u) => (u === undefined ? dateUntil(a, b) : untilUnit(a, b, u)) },
      atStartOfDay: get('LocalDateTime', x => mkDT(x, MIDNIGHT)),
      atTime: M([['LocalTime'], ['int', 'int'], ['int', 'int', 'int'], ['int', 'int', 'int', 'int']], 'LocalDateTime', (x, h, ...r) => mkDT(x, isTime(h) ? h : timeOf(h, ...r))),
    },
  },
  LocalTime: {
    pkg: 'java.time', ctor: ['int', 'int', 'int', 'int'],
    hidden: { hour: 'getHour', minute: 'getMinute', second: 'getSecond', nano: 'getNano' },
    fields: { MIDNIGHT: ['LocalTime', MIDNIGHT], NOON: ['LocalTime', NOON], MIN: ['LocalTime', MIDNIGHT], MAX: ['LocalTime', TIME_MAX] },
    statics: {
      of: st([['int', 'int'], ['int', 'int', 'int'], ['int', 'int', 'int', 'int']], 'LocalTime', (a) => timeOf(...a)),
      ofSecondOfDay: st([['long']], 'LocalTime', ([n]) => ofNanoOfDay(BigInt(valid('SecondOfDay', Number(n))) * G)),
      parse: parse('LocalTime'), now: st([[]], 'LocalTime', (_, ctx) => now(ctx).d.time),
    },
    methods: {
      ...temporal('LocalTime', 'LocalTime', cmpTime), ...timeGetters(self), ...timeWith('LocalTime', self, (_, t) => t), ...timeUnits('LocalTime', timePlus),
      toSecondOfDay: get('int', secondOfDay), toNanoOfDay: get('long', nanoOfDay),
      until: M([['Temporal', 'ChronoUnit']], 'long', untilUnit), atDate: M([['LocalDate']], 'LocalDateTime', (t, d) => mkDT(d, t)),
    },
  },
  LocalDateTime: {
    pkg: 'java.time', ctor: ['LocalDate', 'LocalTime'],
    hidden: { date: 'toLocalDate', time: 'toLocalTime' },
    fields: {},
    statics: {
      of: st([['LocalDate', 'LocalTime'], ...['int', 'Month'].flatMap(m => [5, 6, 7].map(k => ['int', m, ...Array(k - 2).fill('int')]))], 'LocalDateTime',
        ([y, m, d, ...t]) => (isTime(y) ? mkDT(y, m) : mkDT(dateOf(valid('Year', y), mOf(m), d), timeOf(...t)))),
      parse: parse('LocalDateTime'), now: st([[]], 'LocalDateTime', (_, ctx) => now(ctx)),
    },
    methods: {
      ...temporal('LocalDateTime', 'ChronoLocalDateTime', cmpDT), ...dateGetters(x => x.d.date), ...timeGetters(x => x.d.time),
      ...dateWith('LocalDateTime', x => x.d.date, (x, d) => mkDT(d, x.d.time)), ...timeWith('LocalDateTime', x => x.d.time, (x, t) => mkDT(x.d.date, t)),
      ...plusMinus('LocalDateTime', { Days: onDate(plusDays), Weeks: onDate((d, n) => plusDays(d, n * 7)), Months: onDate(plusMonths), Years: onDate(plusYears) }), ...timeUnits('LocalDateTime', dtPlus),
      isEqual: M([['ChronoLocalDateTime']], 'boolean', (a, b) => cmpDT(a, b) === 0),
      until: M([['Temporal', 'ChronoUnit']], 'long', untilUnit), toLocalDate: get('LocalDate', x => x.d.date), toLocalTime: get('LocalTime', x => x.d.time),
    },
  },
  Period: {
    pkg: 'java.time', ctor: ['int', 'int', 'int'],
    hidden: { years: 'getYears', months: 'getMonths', days: 'getDays' },
    fields: { ZERO: ['Period', mkPeriod(0, 0, 0)] },
    statics: {
      between: st([['LocalDate', 'LocalDate']], 'Period', ([a, b]) => dateUntil(a, b)),
      of: st([['int', 'int', 'int']], 'Period', (a) => mkPeriod(...a)), ofYears: st([['int']], 'Period', ([n]) => mkPeriod(n, 0, 0)), ofMonths: st([['int']], 'Period', ([n]) => mkPeriod(0, n, 0)),
      ofWeeks: st([['int']], 'Period', ([n]) => mkPeriod(0, 0, n * 7)), ofDays: st([['int']], 'Period', ([n]) => mkPeriod(0, 0, n)),
    },
    methods: {
      ...common('Period'), getYears: get('int', x => x.d.y), getMonths: get('int', x => x.d.m), getDays: get('int', x => x.d.d),
      toTotalMonths: get('long', x => BigInt(x.d.y * 12 + x.d.m)), isZero: get('boolean', x => x.text === 'P0D'), isNegative: get('boolean', ({ d }) => d.y < 0 || d.m < 0 || d.d < 0),
      ...plusMinus('Period', { Years: ({ d }, n) => mkPeriod(d.y + n, d.m, d.d), Months: ({ d }, n) => mkPeriod(d.y, d.m + n, d.d), Days: ({ d }, n) => mkPeriod(d.y, d.m, d.d + n) }),
      multipliedBy: M([['int']], 'Period', ({ d }, n) => mkPeriod(d.y * n + 0, d.m * n + 0, d.d * n + 0)), negated: get('Period', ({ d }) => mkPeriod(0 - d.y, 0 - d.m, 0 - d.d)),
      normalized: get('Period', ({ d }) => { const t = d.y * 12 + d.m; return mkPeriod(tdiv(t, 12), (t % 12) + 0, d.d); }),
    },
  },
  Duration: {
    pkg: 'java.time', ctor: ['long', 'int'],
    hidden: { seconds: 'getSeconds', nanos: 'getNano' },
    fields: { ZERO: ['Duration', mkDuration(0n)] },
    statics: {
      between: st([['Temporal', 'Temporal']], 'Duration', ([a, b]) => {
        if (a.kind === 'LocalDate') { from('LocalDate', b); throw unsupportedUnit(unit('SECONDS')); }
        const e = from(a.kind, b);
        return mkDuration(a.kind === 'LocalTime' ? nanoOfDay(e) - nanoOfDay(a) : totalNanos(e) - totalNanos(a));
      }),
      ...Object.fromEntries(Object.entries(durUnits).map(([k, u]) => [`of${k}`, st([['long']], 'Duration', ([n]) => mkDuration(BigInt(n) * u))])),
    },
    methods: {
      ...common('Duration'), compareTo: M([['Duration']], 'int', COMPARE.Duration),
      ...Object.fromEntries(Object.entries(durUnits).map(([k, u]) => [`to${k}`, get('long', x => (u >= G ? x.d.s / (u / G) : long(nanosOf(x) / u)))])),
      ...Object.fromEntries(Object.entries(durUnits).flatMap(([k, u]) => [[`plus${k}`, M([['long']], 'Duration', (x, n) => mkDuration(nanosOf(x) + BigInt(n) * u))],
        [`minus${k}`, M([['long']], 'Duration', (x, n) => mkDuration(nanosOf(x) - BigInt(n) * u))]])),
      getSeconds: get('long', x => x.d.s), getNano: get('int', x => x.d.n),
      toDaysPart: get('long', x => x.d.s / 86400n), toHoursPart: get('int', x => Number(x.d.s / 3600n % 24n)), toMinutesPart: get('int', x => Number(x.d.s / 60n % 60n)),
      toSecondsPart: get('int', x => Number(x.d.s % 60n)), toMillisPart: get('int', x => tdiv(x.d.n, 1000000)), toNanosPart: get('int', x => x.d.n),
      plus: M([['Duration']], 'Duration', (a, b) => mkDuration(nanosOf(a) + nanosOf(b))), minus: M([['Duration']], 'Duration', (a, b) => mkDuration(nanosOf(a) - nanosOf(b))),
      multipliedBy: M([['long']], 'Duration', (x, n) => mkDuration(nanosOf(x) * BigInt(n))),
      dividedBy: { params: [['long'], ['Duration']], rets: ['Duration', 'long'], f: (x, n) => {
        const k = isTime(n) ? nanosOf(n) : BigInt(n);
        if (k === 0n) throw arith(!isTime(n) ? 'Cannot divide by zero' : nanosOf(x) === 0n ? 'Division undefined' : 'Division by zero');
        return isTime(n) ? long(nanosOf(x) / k) : mkDuration(nanosOf(x) / k);
      } },
      negated: get('Duration', x => mkDuration(-nanosOf(x))), abs: get('Duration', x => (x.d.s < 0n ? mkDuration(-nanosOf(x)) : x)),
      isZero: get('boolean', x => nanosOf(x) === 0n), isNegative: get('boolean', x => x.d.s < 0n),
    },
  },
  DateTimeFormatter: {
    pkg: 'java.time.format',
    fields: Object.fromEntries(Object.values(ISO).map(f => [f.text, ['DateTimeFormatter', f]])),
    statics: {
      ofPattern: st([['String']], 'DateTimeFormatter', ([p], ctx) => { if (p === null) throw npe('pattern'); return mkFormatter(parsePattern(p.s, ctx), false, p.s); }),
    },
    methods: { ...common('DateTimeFormatter'), format: M([['TemporalAccessor']], 'String', (f, x) => S(formatTime(x, f))) },
  },
  DayOfWeek: {
    pkg: 'java.time', enum: DayOfWeekClass, fields: enumFields(DayOfWeekClass),
    statics: { ...enumStatic(DayOfWeekClass), of: st([['int']], 'DayOfWeek', ([n]) => { if (n < 1 || n > 7) throw dte(`Invalid value for DayOfWeek: ${n}`); return dow(n); }) },
    methods: { ...enumMethods(DayOfWeekClass), ...cycle(DayOfWeekClass, 7) },
  },
  Month: {
    pkg: 'java.time', enum: MonthClass, fields: enumFields(MonthClass),
    statics: { ...enumStatic(MonthClass), of: st([['int']], 'Month', ([n]) => { if (n < 1 || n > 12) throw dte(`Invalid value for MonthOfYear: ${n}`); return month(n); }) },
    methods: { ...enumMethods(MonthClass), ...cycle(MonthClass, 12), length: M([['boolean']], 'int', (x, leap) => monthLen(leap ? 2024 : 2023, ord(x) + 1)),
      minLength: get('int', x => monthLen(2023, ord(x) + 1)), maxLength: get('int', x => monthLen(2024, ord(x) + 1)) },
  },
  ChronoUnit: {
    pkg: 'java.time.temporal', enum: ChronoUnitClass, fields: enumFields(ChronoUnitClass), statics: enumStatic(ChronoUnitClass),
    methods: { ...enumMethods(ChronoUnitClass), between: M([['Temporal', 'Temporal']], 'long', (u, a, b) => untilUnit(a, b, u)) },
  },
};

/** 型 → 引数として入る、本物のインターフェースの名前（このツールでは、引数の検査だけに使う） */
export const TIME_SUPER = {
  LocalDate: ['Temporal', 'TemporalAccessor', 'ChronoLocalDate'], LocalTime: ['Temporal', 'TemporalAccessor'],
  LocalDateTime: ['Temporal', 'TemporalAccessor', 'ChronoLocalDateTime'], Period: ['TemporalAmount'], Duration: ['TemporalAmount'],
};
/** Comparable<…> の … （LocalDate は Comparable<ChronoLocalDate>。<T extends Comparable<T>> の T にはならない） */
export const TIME_COMPARABLE = { LocalDate: 'ChronoLocalDate', LocalDateTime: 'ChronoLocalDateTime<?>', LocalTime: 'LocalTime', Duration: 'Duration', DayOfWeek: 'DayOfWeek', Month: 'Month', ChronoUnit: 'ChronoUnit' };

/** 値 x（JTime か、java.time の enum の定数）のメソッドを呼ぶ。なければ undefined */
export function callTimeMethod(x, name, args) {
  const table = TIME[isTime(x) ? x.kind : x.cls.name].methods;
  if (!Object.hasOwn(table, name)) return undefined;
  if (name !== 'equals' && args.some(a => a === null)) throw npe();
  return table[name].f(x, ...args.map(prim));
}
const prim = (a) => (typeof a === 'bigint' || typeof a === 'boolean' || typeof a === 'number' || typeof a !== 'object' || a === null || isTime(a) || a.__type__ || a.s !== undefined ? a : num(a));
/** クラスの名前 → JBuiltin に渡すメンバー（定数と static のメソッド） */
export const timeMembers = (cls) => ({
  ...Object.fromEntries(Object.entries(TIME[cls].fields).map(([k, [, v]]) => [k, v])),
  ...Object.fromEntries(Object.entries(TIME[cls].statics).map(([k, m]) => [k, (args, ctx) => {
    if (k !== 'parse' && k !== 'valueOf' && k !== 'ofPattern' && args.some(a => a === null)) throw npe();
    return m.f(args.map(prim), ctx);
  }])),
});
