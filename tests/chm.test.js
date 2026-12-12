/**
 * chm.test.js — ConcurrentHashMap を繰り返す順を、本物の Java と多くのキーの集まりで比べる（ADR-023 段階 2・★10 案 a）
 *
 * キーは文字列（英単語・短い文字列）と整数（連続・16 の倍数で同じ位置に集める・負の数）、作り方は new ConcurrentHashMap<>()・
 * (容量)・(マップ)、操作は put と remove。同じ位置に 9 個目が入る形（tryPresize）も入れる。
 * 本物の Java（tests/tools/ChmEcho.java）が必要。本物の結果は tests/.cache/ に残す（tests/tools/real-cache.js）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constructMap, mapPut, mapRemove } from '../src/engine/maps.js';
import { makeString, isString } from '../src/engine/values.js';
import { JAVA_OPTS, cachedReal, contentOf } from './tools/real-cache.js';

const TOOL = 'tests/tools/ChmEcho.java';
const WORDS = 'banana apple cherry date elderberry fig grape kiwi lemon mango nectarine orange papaya quince raspberry strawberry tangerine ugli vanilla watermelon xigua yam zucchini apricot blueberry cantaloupe durian guava honeydew jackfruit kumquat lime lychee mulberry olive peach pear persimmon pineapple plum pomegranate'.split(' ');

/** 決まった種の擬似乱数（テストの入力を毎回同じにする） */
function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x / 2 ** 32; };
}

function cases() {
  const lines = [];
  const r = rng(2026);
  const pick = (n, xs) => { const a = [...xs]; const out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]); return out; };
  for (const n of [1, 2, 5, 11, 12, 13, 20, 24, 25, 30, 40, 43]) {
    lines.push(`d s ${pick(n, WORDS).join(' ')}`);
    lines.push(`d s ${pick(n, WORDS).join(' ')}`);
  }
  for (const n of [3, 12, 13, 25, 49, 50, 97, 100]) lines.push(`d i ${Array.from({ length: n }, (_, i) => i * 7 - 20).join(' ')}`);
  for (const n of [5, 8, 9, 10, 12]) lines.push(`d i ${Array.from({ length: n }, (_, i) => i * 16).join(' ')}`);   // 同じ位置に集める
  lines.push(`d i ${Array.from({ length: 30 }, (_, i) => (i % 3) * 16 + i * 64).join(' ')}`);
  lines.push(`d i ${Array.from({ length: 20 }, () => Math.floor(r() * 1000)).join(' ')}`);
  lines.push(`d s ${WORDS.slice(0, 20).join(' ')} -banana -kiwi -lemon ${WORDS.slice(20, 30).join(' ')}`);
  for (const c of [0, 1, 4, 10, 16, 20, 40]) lines.push(`c${c} s ${pick(25, WORDS).join(' ')}`);
  for (const n of [0, 3, 12, 13, 30]) lines.push(`m s ${pick(n, WORDS).join(' ')}`);
  lines.push(`m i ${Array.from({ length: 40 }, (_, i) => i * 3).join(' ')}`);
  return lines;
}

const strHash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return h; };
const ctx = {
  hashCode: (k) => (isString(k) ? strHash(k.s) : k),
  equals: (a, b) => a === b || (isString(a) && isString(b) && a.s === b.s),
};

/** こちらのエンジンで、ChmEcho.java と同じ 1 行を作る */
function ours(line) {
  const p = line.split(' ');
  const ints = p[1] === 'i';
  const key = (k) => (ints ? Number(k) : makeString(k));
  const apply = (m) => {
    for (const x of p.slice(2)) {
      if (x.startsWith('-')) mapRemove(m, key(x.slice(1)), ctx); else mapPut(m, key(x), 0, ctx);
    }
  };
  let m;
  if (p[0] === 'm') {
    const src = constructMap('HashMap', [], {}, ctx);
    apply(src);
    m = constructMap('ConcurrentHashMap', [src], {}, ctx);
  } else {
    m = constructMap('ConcurrentHashMap', p[0] === 'd' ? [] : [Number(p[0].slice(1))], {}, ctx);
    apply(m);
  }
  return `[${m.entries.map(e => (ints ? String(e.key) : e.key.s)).join(', ')}]`;
}

test('ConcurrentHashMap を繰り返す順が、作り方・キー・put・remove のいろいろな組で本物と一致する（ADR-023 段階 2・★10）', async () => {
  const lines = cases();
  const input = lines.join('\n') + '\n';
  const real = await cachedReal('chm', [contentOf(TOOL), input], async () => execFileSync('java', [...JAVA_OPTS, TOOL], { input, maxBuffer: 1 << 26 }).toString().split('\n'));
  const diffs = [];
  lines.forEach((l, i) => { const o = ours(l); if (o !== real[i]) diffs.push(`${l}\n  java=${real[i]}\n  ours=${o}`); });
  assert.equal(diffs.length, 0, `${diffs.length} / ${lines.length} 件が違う：\n${diffs.slice(0, 5).join('\n')}`);
});
