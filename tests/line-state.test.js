/**
 * line-state.test.js — 変数の状態の変化の列を本物の Java と比べる（開発計画書 7 節）
 *
 * 本物の Java 側（tests/tools/TraceStates.java。JDI）は、メソッドに入ったとき・各行の実行前・メソッドを抜けるときに、
 * そのフレームのローカル変数（this を除く）の値を読み、前回から変わったものを「メソッド名:変数名=値」として順に記録する。
 * JavaDebugger 側は、トレースのうち同じ時点に当たるイベント（フレームの最初のイベント、同じフレームで行が変わった
 * 最初のイベント、メソッドを抜ける直前のイベント）で同じように記録する。呼び出しはフレームの callId で区別する。
 * 同じ時点で変わった変数は、どちらも名前の順に並べる。
 *
 * 出力の比較（oracle.test.js）では見えない、途中の変数の値の誤り（型の変換・参照の共有・スコープ）を見つけるためのテスト。
 * スタックのあふれを捕まえるプログラム（stack_overflow_*。深さが本物と違う）は対象外。例外で終わるプログラム（uncaught_*）は、例外が起きるまでを比べる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cpus } from 'node:os';
import { JavaDebugger } from '../src/engine/java-debugger.js';
import { stateChanges } from './tools/state-changes.js';
import { JAVA_OPTS, cachedReal, contentOf } from './tools/real-cache.js';

const ROOT = new URL('..', import.meta.url).pathname;
const files = [
  ...readdirSync(join(ROOT, 'samples')).map(f => join('samples', f)),
  // stack_overflow_（再帰の深さが本物と違う）は対象外。uncaught_（例外で終わる）は、例外が起きるまでを比べる
  ...readdirSync(join(ROOT, 'tests/cases')).filter(f => !f.startsWith('stack_overflow_')).map(f => join('tests/cases', f)),
].filter(f => f.endsWith('.java')).sort();

/** 入力欄の内容：ファイルと同じ名前の .stdin（なければ空） */
const stdinFile = (f) => join(ROOT, f.replace(/\.java$/, '.stdin'));
const stdinOf = (f) => (existsSync(stdinFile(f)) ? readFileSync(stdinFile(f), 'utf8') : '');

/** 本物の Java の変数の状態の変化（結果は tests/.cache/ に残す。tests/tools/real-cache.js） */
function realChanges(file) {
  const tool = join(ROOT, 'tests/tools/TraceStates.java');
  return cachedReal('trace', [contentOf(tool), contentOf(join(ROOT, file)), stdinOf(file)], () => realChangesNow(file));
}

function realChangesNow(file) {
  return new Promise((resolve, reject) => {
    execFile('java', [...JAVA_OPTS, join(ROOT, 'tests/tools/TraceStates.java'), join(ROOT, file), ...(existsSync(stdinFile(file)) ? [stdinFile(file)] : [])], { maxBuffer: 1 << 26, timeout: 120000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message)); else resolve(JSON.parse(stdout));
    });
  });
}

const results = new Map();
{
  const queue = [...files];
  await Promise.all(Array.from({ length: Math.min(cpus().length, 8) }, async () => {
    while (queue.length) { const f = queue.shift(); results.set(f, await realChanges(f)); }
  }));
}

for (const f of files) {
  test(`変数の状態の変化：${f}`, () => {
    const expected = results.get(f);
    const uncaught = f.includes('/uncaught_');
    let trace;
    try {
      trace = new JavaDebugger(readFileSync(join(ROOT, f), 'utf8'), { maxSteps: 2_000_000, stdin: stdinOf(f) }).trace;
      assert.ok(!uncaught, '例外で終わるはずのプログラムが、最後まで動いた');
    } catch (e) {
      if (!uncaught || !e.partialTrace) throw e;
      trace = e.partialTrace;   // 例外が起きるまでのトレース
    }
    // 例外で終わることは本物の道具の error で確かめる（例外の種類と文面は oracle.test.js が比べる）
    assert.equal(expected.error === null, !uncaught);
    // Object.toString() のハッシュ値（Main$Account@1b6d3586）は、本物では実行ごとに変わるので比べない
    const hashless = (xs) => xs.map(c => c.replace(/@[0-9a-f]{1,8}\b/g, '@…'));
    // スレッド（ADR-023）：切り替わる順は本物では実行ごとに変わるので、スレッドごとの列を比べる（「スレッド名|」で分ける）
    // 並べ替え・TreeMap などが自作の Comparator の compare を呼ぶ回数と順は、本物と違う（ラムダ式と同じ。マニュアルに書いてある）ので、そのフレームは比べない
    const byLibrary = /\bComparator</.test(readFileSync(join(ROOT, f), 'utf8')) ? /^compare:/ : null;
    const byThread = (xs) => {
      const m = {};
      for (const c of hashless(xs)) {
        const at = /^([^|:]+)\|/.exec(c);
        const change = at ? c.slice(at[0].length) : c;
        // 匿名クラスのコンストラクタは javac が作ったもの（本物の道具では「6:legs=4」）。書いていないので、こちらでは見せない（ADR-028）
        if (byLibrary?.test(change) || /^\d+:/.test(change)) continue;
        (m[at ? at[1] : 'main'] ??= []).push(change);
      }
      return m;
    };
    assert.deepEqual(byThread(stateChanges(trace)), byThread(expected.changes));
  });
}
