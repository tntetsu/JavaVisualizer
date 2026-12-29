/**
 * time.test.js — java.time（LocalDate・LocalTime・LocalDateTime・Period・Duration・DateTimeFormatter と enum）の計算・表示・例外の文面を、
 * 本物の Java と多くの組み合わせで比べる（ADR-038）
 *
 * 本物の Java（tests/tools/TimeEcho.java）が必要。本物の結果は tests/.cache/ に残す（tests/tools/real-cache.js）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { TIME, callTimeMethod, timeMembers, timeEnumText } from '../src/engine/time.js';
import { isArray, isString, isTime, makeString, JavaError } from '../src/engine/values.js';
import { JAVA_OPTS, cachedReal, contentOf } from './tools/real-cache.js';

const TOOL = 'tests/tools/TimeEcho.java';
const VALUES = {
  int: ['0', '1', '2', '12', '13', '28', '29', '31', '59', '60', '-1', '366', '2024'],
  long: ['0', '1', '-1', '7', '13', '29', '-60', '365', '100000'],
  boolean: ['true', 'false'],
  LocalDate: ['2026-12-29', '2024-02-29', '2023-03-31', '2025-01-01', '1970-01-01', '1999-12-31', '0001-01-01', '0000-02-29', '-0001-11-30', '9999-12-31', '+12345-06-07', '1900-03-01', '2000-02-28'],
  LocalTime: ['00:00', '09:30', '12:00', '23:59:59.999999999', '18:05:07', '01:02:03.004', '06:07:08.000009', '23:00:00.000000001'],
  LocalDateTime: ['2026-12-29T18:00', '2024-02-29T00:00', '2024-02-28T23:59:59.999999999', '1969-12-31T12:30:15.5', '2025-01-31T09:05', '0000-01-01T00:00:01'],
  Period: ['P0D', 'P1Y2M3D', 'P-1M', 'P14M', 'P2Y', 'P-3D', 'P1Y-13M40D'],
  Duration: ['PT0S', 'PT8H45M', 'PT-0.5S', 'PT-1.5S', 'PT26H0.000000001S', 'PT59.9S', 'PT-25H-3M', 'PT0.000000001S', 'PT72H'],
  DayOfWeek: ['MONDAY', 'THURSDAY', 'SUNDAY'], Month: ['JANUARY', 'FEBRUARY', 'JUNE', 'DECEMBER'],
  ChronoUnit: ['NANOS', 'MICROS', 'MILLIS', 'SECONDS', 'MINUTES', 'HOURS', 'HALF_DAYS', 'DAYS', 'WEEKS', 'MONTHS', 'YEARS', 'DECADES', 'CENTURIES', 'MILLENNIA', 'ERAS', 'FOREVER'],
  DateTimeFormatter: ['yyyy/MM/dd', 'yyyyMMdd', 'yy-M-d', 'uuuu.D', 'd MMM yyyy', 'EEEE, MMMM d, y', 'E MMMMM EEEEE', 'HH:mm', 'HH:mm:ss.SSS', 'h:mm a', 'kk-KK', 'HHmmss', "yyyy'年'M'月'd'日'", "h 'o''clock' ''a",
    'yyyy-MM-dd[ HH:mm]', 'yyyyMMddHHmmssSSS', 'D/yyy'],
};
VALUES.Temporal = VALUES.TemporalAccessor = [['LocalDate', 0], ['LocalDate', 1], ['LocalTime', 1], ['LocalTime', 3], ['LocalDateTime', 0], ['LocalDateTime', 2], ['LocalDateTime', 3]];
VALUES.TemporalAmount = [...VALUES.Period.map((_, i) => ['Period', i]), ...VALUES.Duration.map((_, i) => ['Duration', i])];
VALUES.Object = [['LocalDate', 0], ['LocalTime', 2], ['Period', 1], ['Duration', 0], ['Month', 0]];
const ALIAS = { ChronoLocalDate: 'LocalDate', ChronoLocalDateTime: 'LocalDateTime' };
const argsOf = (type) => { const t = ALIAS[type] ?? type; return VALUES[t].map(v => (Array.isArray(v) ? `${v[0]}:${VALUES[v[0]][v[1]]}` : `${t}:${v}`)); };

const PARSE = {
  LocalDate: ['2026-12-29', '2026-02-29', '2026-02-30', '2026-13-01', '2026-00-01', '2026-1-05', '2026/01/05', '20260105', '', 'abc', '2026-01-05 ', '2026-01-051', '12026-01-05', '+12026-01-05', '+2026-01-05', '-2026-01-05', '-0000-01-01',
    '026-01-05', '2026-04-31', '2026-01-32', '2026-01-05T10:20', `2026-01-05${'x'.repeat(80)}`],
  LocalTime: ['10:20', '10:20:30', '10:20:30.5', '10:20:30.', '10:20:30.1234567891', '24:00', '10:60', '10:20:60', '9:30', '10', '10:2', '10:20:3', '10:20:99', 'T10:20', '1020', '10:20:30,5', '2026-01-05'],
  LocalDateTime: ['2026-12-29T18:00', '2026-12-29t18:00:01', '2026-12-29 18:00', '2026-12-29', '2026-12-29T', '2026-02-29T10:00', '2026-12-29T25:00', '2026-12-29T10:20:30.000001'],
};
const WITH = [
  ['yyyy/MM/dd', ['2026/01/05', '2026/1/5', '2026/02/30', '2026/04/31', '2026/02/32', '12026/01/05', '+12026/01/05', '0000/01/01', '2026/13/01', '-2026/01/01']],
  ['yyyyMMdd', ['20260105', '2026105', '120260105', '+120260105', '2026010', '2026-01-05']], ['yy-M-d', ['26-1-5', '99-12-31', '26-01-05', '2026-1-5', '26-1-0']],
  ['d MMM yyyy', ['5 Jan 2026', '05 Jan 2026', '5 jan 2026', '5 January 2026', '31 Sep 2026']], ['EEEE, MMMM d, y', ['Monday, January 5, 2026', 'Tuesday, January 5, 2026', 'Mon, January 5, 2026', 'Monday, January 5, 5']],
  ['HH:mm', ['10:20', '24:00', '24:01', '1:20', '10:61']], ['h:mm a', ['1:05 PM', '12:00 AM', '12:30 PM', '13:00 PM', '1:05 pm', '0:10 AM']], ['HHmmss', ['102030', '10203']], ['HH', ['10', '30']],
  ['yyyy-MM-dd[ HH:mm]', ['2026-01-05', '2026-01-05 10:20', '2026-01-05 10', '2026-01-05 1:20']], ['yyyy-MM-dd HH:mm', ['2026-01-05 24:00', '2026-02-30 10:20', '2026-01-05']],
  ['yyyyMMddHHmmssSSS', ['20260105102030456', '2026010510203045']], ['uuuu-D', ['2026-5', '2026-366', '2024-366', '2024-367']], ["yyyy'年'M'月'd'日'", ['2026年1月5日', '2026年1月5']], ['kk:mm', ['24:10', '0:10', '00:10']],
  ['MM-dd', ['01-05']],   // yyyy-MM は、文面の {Year=…, MonthOfYear=…} の順が本物でも実行ごとに変わるので比べない
];

function cases() {
  const lines = [];
  const add = (cls, name, self, args) => lines.push([cls, name, self, ...args].join('\t'));
  // 引数の組み合わせ。多すぎるときは、一様に間引く（素数の間隔。毎回同じ選び方）。番号から直接作り、全部は並べない
  const cross = (lists, limit) => {
    const total = lists.reduce((n, l) => n * l.length, 1);
    return Array.from({ length: Math.min(total, limit) }, (_, i) => {
      let k = total <= limit ? i : (i * 7919) % total;
      return lists.map(l => { const x = l[k % l.length]; k = Math.floor(k / l.length); return x; });
    });
  };
  for (const [cls, c] of Object.entries(TIME)) {
    for (const [name, m] of Object.entries(c.methods)) {
      if (name === 'hashCode' && (c.enum || cls === 'DateTimeFormatter')) continue;   // 本物でも実行ごとに違う
      if (name === 'toString' && cls === 'DateTimeFormatter') continue;   // 書式の文字列をそのまま出すことにした（ADR-038 の「まだ扱わないもの」）
      for (const ps of m.params) for (const a of VALUES[cls]) for (const args of cross(ps.map(argsOf), 220)) add(cls, name, a, args);
    }
    for (const [name, m] of Object.entries(c.statics)) {
      if (/^(now|parse|valueOf|ofPattern)$/.test(name)) continue;
      for (const ps of m.params) for (const args of cross(ps.map(argsOf), 400)) add(cls, name, '', args);
    }
  }
  for (const [cls, list] of Object.entries(PARSE)) {
    for (const s of list) add(cls, 'parse', '', [`String:${s}`]);
    for (const [f, texts] of WITH) for (const s of texts) add(cls, 'parse', '', [`String:${s}`, `DateTimeFormatter:${f}`]);
  }
  for (const f of ['b', 'ddd', 'HHH', 'aa', 'MMMMMM', 'SSSSSSSSSS', "yyyy'x", 'yyyy]', 'yyyy{', "''", 'yyyy-MM-dd']) add('LocalDate', 'parse', '', ['String:2026-01-05', `DateTimeFormatter:${f}`]);
  for (const [c, s] of [['DayOfWeek', 'MONDAY'], ['DayOfWeek', 'Monday'], ['Month', 'MAY'], ['ChronoUnit', 'days'], ['ChronoUnit', 'DAYS']]) add(c, 'valueOf', '', [`String:${s}`]);
  return lines;
}

const ctx = { unsupported: (ja) => { throw new Error(ja); } };
const statics = Object.fromEntries(Object.keys(TIME).map(k => [k, timeMembers(k)]));
function value(type, s) {
  if (type === 'int') return Number(s);
  if (type === 'long') return BigInt(s);
  if (type === 'boolean') return s === 'true';
  if (type === 'String') return makeString(s);
  if (type === 'DateTimeFormatter') return statics[type].ofPattern([makeString(s)], ctx);
  if (TIME[type].enum) return statics[type][s];
  if (type === 'Period') { const [, y = 0, m = 0, d = 0] = s.match(/^P(?:(-?\d+)Y)?(?:(-?\d+)M)?(?:(-?\d+)D)?$/); return statics.Period.of([Number(y), Number(m), Number(d)], ctx); }
  if (type === 'Duration') {
    const [, h = 0, m = 0, sec = '0'] = s.match(/^PT(?:(-?\d+)H)?(?:(-?\d+)M)?(?:(-?[\d.]+)S)?$/);
    const [, neg, w, f = ''] = sec.match(/^(-?)(\d+)(?:\.(\d+))?$/);
    const n = BigInt(w) * 1000000000n + BigInt(f.padEnd(9, '0'));
    return statics.Duration.ofNanos([(BigInt(h) * 3600n + BigInt(m) * 60n) * 1000000000n + (neg ? -n : n)], ctx);
  }
  return statics[type].parse([makeString(s)], ctx);
}
const show = (r) => (isArray(r) ? `[${r.map(show).join(', ')}]` : isString(r) ? r.s : isTime(r) ? r.text : r?.__enum ? timeEnumText(r) : String(r));
/** こちらのエンジンで、TimeEcho.java と同じ 1 行を作る */
function ours(line) {
  const [cls, name, self, ...rest] = line.split('\t');
  try {
    const args = rest.map(x => { const i = x.indexOf(':'); return value(x.slice(0, i), x.slice(i + 1)); });
    return show(self === '' ? statics[cls][name](args, ctx) : callTimeMethod(value(cls, self), name, args));
  } catch (e) {
    if (e instanceof JavaError) return `!${e.cls}: ${e.javaMessage}`;
    throw e;
  }
}

test('ADR-038：java.time のメソッド・parse・format の結果と例外の文面が本物と一致する', async () => {
  const lines = cases();
  const input = `${lines.join('\n')}\n`;
  const real = await cachedReal('time', [contentOf(TOOL), input], async () => execFileSync('java', [...JAVA_OPTS, '-Duser.language=en', '-Duser.country=US', TOOL], { input, maxBuffer: 1 << 28 }).toString().split('\n'));
  const diffs = [];
  lines.forEach((l, i) => { const o = ours(l); if (o !== real[i]) diffs.push(`${l}\n  java=${real[i]}\n  ours=${o}`); });
  assert.deepEqual(diffs.slice(0, Number(process.env.DIFFS ?? 25)), [], `${diffs.length} 件の違い（全 ${lines.length} 件）`);
});
