/**
 * bigint.test.js — java.math.BigInteger の計算・表示・例外の文面を、本物の Java と多くの組み合わせで比べる（ADR-037）
 *
 * 本物の Java（tests/tools/BigIntegerEcho.java）が必要。本物の結果は tests/.cache/ に残す（tests/tools/real-cache.js）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BIGINTEGER_METHODS, callBigIntegerMethod, parseBigInteger } from '../src/engine/bigint.js';
import { javaFormat } from '../src/engine/builtins.js';
import { isArray, isDouble, isString, makeString, doubleToString, JavaError } from '../src/engine/values.js';
import { JAVA_OPTS, cachedReal, contentOf } from './tools/real-cache.js';

const TOOL = 'tests/tools/BigIntegerEcho.java';
const BIG = ['0', '1', '-1', '2', '-2', '7', '-8', '10', '97', '-100', '255', '-256', '2147483647', '-2147483648', '4294967296', '9223372036854775807', '-9223372036854775808',
  '18446744073709551616', '123456789012345678901234567890', '-340282366920938463463374607431768211456', '1000000007'];
const INTS = ['0', '1', '2', '3', '5', '31', '32', '33', '64', '100', '-1', '-3'];

function cases() {
  const lines = [];
  for (const [name, m] of Object.entries(BIGINTEGER_METHODS)) {
    if (name === 'nextProbablePrime' || name === 'isProbablePrime') continue;   // 下で、小さい正の数だけ
    for (const ps of m.params) {
      for (const a of BIG) {
        if (!ps.length) lines.push(`${name}|${a}`);
        else if (ps.length === 2) for (const e of ['0', '1', '-1', '65537', '-3']) for (const n of ['1', '10', '1000000007', '0', '-5']) lines.push(`${name}|${a}|${e}|${n}`);
        else for (const b of ps[0] === 'int' ? INTS : BIG) lines.push(`${name}|${a}|${b}`);
      }
    }
  }
  for (let i = 0; i < 60; i++) lines.push(`isProbablePrime|${i}|20`, `nextProbablePrime|${i * 7}`);
  lines.push('isProbablePrime|2305843009213693951|20', 'isProbablePrime|2305843009213693953|20', 'isProbablePrime|-7|20', 'isProbablePrime|8|0', 'nextProbablePrime|-1', 'nextProbablePrime|1000000000000');
  for (const s of ['', '-', '+', '+5', '-0', '007', '1-2', '1+2', '--1', '-+1', '+-1', '1.5', ' 1', '1 ', '12x', '123456789012x', 'x23456789012', '0x1F', '00000000000z', 'ff', 'FF', '-7fffffffffffffffffff', '102', 'zz']) {
    for (const r of ['10', '16', '2', '36', '1', '37']) lines.push(`parse|${s}|${r}`);
  }
  for (const f of ['%d', '%,d', '%+d', '%20d', '%-20d|', '%020d', '%(d', '% d', '%s', '%30s', '%x', '%X', '%o', '%10x', '%b', '%f', '%c', '%e']) {
    if (!f.includes('|')) for (const a of ['0', '-42', '123456789012345678901234567890']) lines.push(`format|${f}|${a}`);
  }
  return lines;
}

const show = (r) => (isArray(r) ? `[${r.map(show).join(', ')}]` : isString(r) ? r.s : isDouble(r) ? doubleToString(r.v) : String(r));
/** こちらのエンジンで、BigIntegerEcho.java と同じ 1 行を作る */
function ours(line) {
  const p = line.split('|');
  const big = (s) => parseBigInteger(makeString(s));
  try {
    if (p[0] === 'parse') return show(parseBigInteger(makeString(p[1]), Number(p[2])));
    if (p[0] === 'format') return javaFormat(p[1], [big(p[2])], { str: show });
    const types = BIGINTEGER_METHODS[p[0]].params.find(ps => ps.length === p.length - 2);
    return show(callBigIntegerMethod(big(p[1]), p[0], p.slice(2).map((x, i) => (types[i] === 'int' ? Number(x) : big(x)))));
  } catch (e) {
    if (e instanceof JavaError) return `!${e.cls}: ${e.javaMessage}`;
    throw e;
  }
}

test('BigInteger のメソッド・new BigInteger(文字列, 基数)・printf の結果と例外の文面が本物と一致する', async () => {
  const lines = cases();
  const input = lines.join('\n') + '\n';
  const real = await cachedReal('bigint', [contentOf(TOOL), input], async () => execFileSync('java', [...JAVA_OPTS, TOOL], { input, maxBuffer: 1 << 26 }).toString().split('\n'));
  const diffs = [];
  lines.forEach((l, i) => { const o = ours(l); if (o !== real[i]) diffs.push(`${l}\n  java=${real[i]}\n  ours=${o}`); });
  assert.deepEqual(diffs.slice(0, 25), [], `${diffs.length} 件の違い（全 ${lines.length} 件）`);
});

test('ADR-037：大きすぎる計算は、画面が止まらないうちに本物と同じ種類の例外にする', () => {
  const two = parseBigInteger(makeString('2'));
  assert.throws(() => callBigIntegerMethod(two, 'pow', [2147483647]), (e) => e.cls === 'ArithmeticException' && e.javaMessage === 'BigInteger would overflow supported range');
  assert.throws(() => callBigIntegerMethod(two, 'shiftLeft', [2147483647]), (e) => e.cls === 'ArithmeticException');
});
