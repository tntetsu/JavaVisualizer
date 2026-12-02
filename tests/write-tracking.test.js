/**
 * write-tracking.test.js — 書き込みを数えて、外側のフレームの写しを作らずに済ませる記録（ADR-014、台帳 XR-019）
 *
 * 評価器が書き込みを知らせ忘れると、外側のフレームが古い値のまま表示される。追跡あり・なしのトレースを、
 * 全プログラムでイベントごとに同一性の形まで比べて確かめる（GoVisualizer の tests/engine.test.js と同じ考え）。
 * 内側から外側のフレームにも見える物を書き換える形は tests/cases/write_tracking_outer.java に集めた
 * （本物の Java との比較にも入る）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runJava } from '../src/engine/java-debugger.js';

const ROOT = new URL('..', import.meta.url).pathname;

/** イベントを、1 つのイベントの中の同一性の形まで含めて文字列にする（GoVisualizer の tests/tools/trace-serialize.js と同じ） */
function serializeEvent(ev) {
  const ids = new Map();
  const out = (v) => {
    if (v === undefined) return 'u';
    if (typeof v === 'bigint') return `${v}n`;
    if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
    if (typeof v === 'function') return `fn:${v.name}`;
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (ids.has(v)) return `@${ids.get(v)}`;
    ids.set(v, ids.size);
    const proto = Object.getPrototypeOf(v);
    const tag = Array.isArray(v) ? 'A' : proto === Object.prototype || proto === null ? 'O' : null;
    if (!tag) return `${proto?.constructor?.name ?? 'N'}#${ids.get(v)}`;
    return `${tag}#${ids.get(v)}{${Object.keys(v).map(k => `${k}:${out(v[k])}`).join(',')}}`;
  };
  return out(ev);
}

const traceOf = (src, stdin, trackWrites) => {
  try { return runJava(src, { stdin, maxSteps: 50_000, trackWrites }).trace; } catch (e) { return e.partialTrace ?? []; }
};

const programs = ['samples', 'tests/cases', 'tests/compile-errors']
  .flatMap(d => readdirSync(join(ROOT, d)).filter(f => f.endsWith('.java')).sort().map(f => `${d}/${f}`));

test('ADR-014：全プログラムで、書き込みの追跡あり・なしのトレースが、イベントごとに同一性の形まで同じ', () => {
  assert.ok(programs.includes('tests/cases/write_tracking_outer.java'));
  const bad = [];
  for (const f of programs) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    const sf = join(ROOT, f.replace(/\.java$/, '.stdin'));
    const stdin = existsSync(sf) ? readFileSync(sf, 'utf8') : '';
    const a = traceOf(src, stdin, false), b = traceOf(src, stdin, true);
    if (a.length !== b.length) { bad.push(`${f}：イベントの数 ${a.length} → ${b.length}`); continue; }
    // 大きなトレース（深い再帰）は、97 個に 1 つと最後の 200 個だけを比べる（全部を文字列にすると 1 分かかる。GoVisualizer と同じ）
    const pick = (k) => a.length <= 5000 || k % 97 === 0 || k >= a.length - 200;
    const i = a.findIndex((e, k) => pick(k) && serializeEvent(e) !== serializeEvent(b[k]));
    if (i >= 0) bad.push(`${f}：イベント ${i}（${a[i].phase} ${a[i].nodeType} ${a[i].loc.line} 行目）`);
  }
  assert.deepEqual(bad, []);
});

test('ADR-014：深い再帰でも、外側のフレームを毎回は写さない（記録の時間が深さの 2 乗にならない）', async () => {
  const { Scope } = await import('js-interpreter/core');
  const src = 'public class Main {\n    static int sum(int n) {\n        if (n == 0) return 0;\n        return n + sum(n - 1);\n    }\n'
    + '    public static void main(String[] args) {\n        System.out.println(sum(300));\n    }\n}\n';
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    const { trace } = runJava(src);
    // 追跡しなければ、イベント × 深さ（約 120 万回）。追跡すれば、イベントごとに一番内側の 1〜2 回
    assert.ok(calls < trace.length * 3, `フレームを写した回数 ${calls}（イベント ${trace.length}）`);
  } finally { Scope.prototype.snapshotFrom = orig; }
});

test('ADR-014：トレースの末尾を切り詰めたら（try の中の例外）、次のイベントでは全部のフレームを写す', async () => {
  const { Scope } = await import('js-interpreter/core');
  const { TrackingRecorder, TrackedMap } = await import('../src/engine/write-tracking.js');
  const scope = (parent) => { const s = new Scope(parent, 'function'); s.bindings = new TrackedMap(s); return s; };
  const rec = new TrackingRecorder(0);
  const g = scope(null);
  let outer = g;
  const ev = (env) => rec.record({ type: 'E', loc: { line: 1, column: 1 } }, env, 0, 0, () => 0);
  for (let i = 0; i < 4; i++) {
    const f = scope(g);
    f.define('n', i);
    rec.record({ type: 'Call', loc: { line: 1, column: 1 } }, outer, 0, i, () => { rec.pushFrame({ name: 'f' }, f); return 0; });
    outer = f;
  }
  ev(outer); ev(outer);
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    ev(outer);
    assert.equal(calls, 2, '書き込みがなければ、一番内側だけ（enter と exit で 2 回）');
    calls = 0;
    rec.invalidate();
    ev(outer);
    assert.equal(calls, 4 + 1, '切り詰めた後は、enter で全部のフレームを写し直す（exit は一番内側だけ）');
  } finally { Scope.prototype.snapshotFrom = orig; }
});

test('ADR-014：1 つのイベントの間に書き込んだスコープが多すぎたら、全部のフレームを写し直す（GoVisualizer と同じ）', async () => {
  const { Scope } = await import('js-interpreter/core');
  const { TrackingRecorder, TrackedMap } = await import('../src/engine/write-tracking.js');
  const scope = (parent) => { const s = new Scope(parent, 'function'); s.bindings = new TrackedMap(s); return s; };
  const rec = new TrackingRecorder(0);
  const g = scope(null);
  let outer = g;
  const ev = (env) => rec.record({ type: 'E', loc: { line: 1, column: 1 } }, env, 0, 0, () => 0);
  for (let i = 0; i < 5; i++) {
    const f = scope(g);
    f.define('n', i);
    rec.record({ type: 'Call', loc: { line: 1, column: 1 } }, outer, 0, i, () => { rec.pushFrame({ name: 'f' }, f); return 0; });
    outer = f;
  }
  ev(outer); ev(outer);
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    ev(outer);
    assert.equal(calls, 2, '書き込みがなければ、一番内側だけ（enter と exit で 2 回）');
    calls = 0;
    for (let i = 0; i < 70; i++) scope(g).define('x', i);   // どのフレームでもないスコープへの書き込みが 70 個
    ev(outer);
    assert.equal(calls, 5 + 1, '多すぎたら、enter で全部のフレームを写し直す（exit は一番内側だけ）');
  } finally { Scope.prototype.snapshotFrom = orig; }
});
