/**
 * random.test.js — java.util.Random の値の列を、本物の Java と多くの種・上限で比べる（ADR-022）
 *
 * 種は 0・負・大きい long・乱数を混ぜ、上限は 2 のべき乗（掛け算の道）・そうでない数（取り直しの道）・int の端を混ぜる。
 * 本物の Java（tests/tools/RandomEcho.java）が必要。本物の結果は tests/.cache/ に残す（tests/tools/real-cache.js）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRandom } from '../src/engine/builtins.js';
import { doubleToString } from '../src/engine/values.js';
import { JAVA_OPTS, cachedReal, contentOf } from './tools/real-cache.js';

const TOOL = 'tests/tools/RandomEcho.java';
const SEEDS = ['0', '1', '-1', '42', '7', '2026', '123456789', '-987654321', '9223372036854775807', '-9223372036854775808', '281474976710655', '25214903917'];
const BOUNDS1 = ['1', '2', '6', '10', '16', '100', '1000', '1073741824', '1073741825', '1500000000', '2147483647'];
const BOUNDS2 = [['0', '10'], ['-5', '5'], ['1', '7'], ['-8', '8'], ['-2147483648', '2147483647'], ['-2000000000', '2000000000'], ['100', '101'], ['-1000000000', '1500000000']];

function cases() {
  const lines = [];
  for (const s of SEEDS) {
    for (const m of ['nextInt', 'nextLong', 'nextDouble', 'nextBoolean', 'nextGaussian']) lines.push(`${s} ${m}`);
    for (const b of BOUNDS1) lines.push(`${s} nextInt1 ${b}`);
    for (const [a, b] of BOUNDS2) lines.push(`${s} nextInt2 ${a} ${b}`);
    for (const n of ['2', '5', '10', '52']) lines.push(`${s} shuffle ${n}`);
  }
  return lines;
}

/** こちらのエンジンで、RandomEcho.java と同じ 1 行を作る */
function ours(line) {
  const [seed, m, a, b] = line.split(' ');
  const r = createRandom(BigInt(seed)).members;
  const vs = [];
  for (let i = 0; i < 16; i++) {
    switch (m) {
      case 'nextInt': vs.push(String(r.nextInt())); break;
      case 'nextInt1': vs.push(String(r.nextInt([+a]))); break;
      case 'nextInt2': vs.push(String(r.nextInt([+a, +b]))); break;
      case 'nextLong': vs.push(String(r.nextLong())); break;
      case 'nextDouble': vs.push(doubleToString(r.nextDouble().v)); break;
      case 'nextBoolean': vs.push(String(r.nextBoolean())); break;
      case 'nextGaussian': vs.push(doubleToString(r.nextGaussian().v)); break;
      case 'shuffle': {
        const xs = Array.from({ length: +a }, (_, k) => k);
        for (let k = xs.length; k > 1; k--) { const j = r.nextInt([k]); [xs[k - 1], xs[j]] = [xs[j], xs[k - 1]]; }
        vs.push(`[${xs.join(',')}]`);
        break;
      }
    }
  }
  return vs.join(' ');
}

test('Random の nextInt・nextInt(上限)・nextInt(下限, 上限)・nextLong・nextDouble・nextBoolean・nextGaussian と shuffle の並びが本物と一致する', async () => {
  const lines = cases();
  const input = lines.join('\n') + '\n';
  const real = await cachedReal('random', [contentOf(TOOL), input], async () => execFileSync('java', [...JAVA_OPTS, TOOL], { input, maxBuffer: 1 << 26 }).toString().split('\n'));
  const diffs = [];
  lines.forEach((l, i) => { const o = ours(l); if (o !== real[i]) diffs.push(`${l}\n  java=${real[i]}\n  ours=${o}`); });
  assert.deepEqual(diffs.slice(0, 5), [], `${diffs.length} 件の違い（全 ${lines.length} 件）`);
});
