/**
 * compare-lib-release.mjs — 前に Release に出した配布物と今のソースで、トレースを比べる（ADR-017、docs/library-plan.md 7 節。PyVisualizer の同じ計画の 7.1 節の 2）
 *
 *   node scripts/compare-lib-release.mjs                  # いちばん新しい Release の版と比べる（gh で取ってくる）
 *   node scripts/compare-lib-release.mjs --base 0.1.0     # 版を指定する
 *   node scripts/compare-lib-release.mjs --base <file.js> # 手元の配布物と比べる
 *
 * 全部の題材とテストのプログラム（samples/・tests/cases/）を、英語と日本語で実行し、結果の状態・出力・エラー・イベントの数・
 * humanStep の止まる所・traceToJSON の形のトレースを比べる。違いがあれば、新しい版を出すときに PATCH（形が変わったら MINOR）を上げ、
 * docs/library.md の「変更の記録」に違いを書く。違いがあれば終了コード 1。
 * 比べるのは約束した形（traceToJSON）なので、エンジンの内部の表現が変わっただけでは違いにならない。
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as current from '../src/lib/java-interpreter.js';
import { programs } from './compare-traces.mjs';
import { downloadRelease, releasedVersions } from './lib-releases.mjs';

/** 1 つのプログラムの結果を、比べる形にまとめる */
export function summarize(lib, { src, stdin }, lang) {
  const r = lib.run(src, { stdin, lang });
  const dbg = lib.createDebugger(r);
  const stops = [];
  for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) stops.push(dbg.cursor);
  return {
    status: r.status,
    output: r.output,
    error: r.error,
    events: r.trace.length,
    stops,
    trace: traceHash(lib, r.trace),
  };
}

/**
 * traceToJSON の形のトレースのハッシュ。イベントごとに足す（traceToJSON はイベントごとに書くので、まとめて書いたのと同じ。
 * 大きいトレースは 1 本の文字列にすると JS の文字列の上限を超える）
 */
function traceHash(lib, trace) {
  const h = createHash('sha256');
  for (const ev of trace) h.update(JSON.stringify(lib.traceToJSON([ev])[0]) + '\n');
  return h.digest('hex').slice(0, 16);
}

/** 2 つの配布物（またはソース）で、全部のプログラムを比べる。違いの一覧を返す */
export function compareLibs(base, now, list = programs()) {
  const diffs = [];
  for (const p of list) {
    for (const lang of ['en', 'ja']) {
      const a = summarize(base, p, lang);
      const b = summarize(now, p, lang);
      const fields = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      if (fields.length) diffs.push({ name: `${p.name} (${lang})`, fields, before: a, after: b });
    }
  }
  return diffs;
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--base');
  let base = i >= 0 ? args[i + 1] : null;
  let tmp = null;
  if (!base || /^\d+\.\d+\.\d+$/.test(base)) {
    const version = base ?? releasedVersions()[0];
    if (!version) {
      console.log('Release に出した版がまだない（比べる相手がない）');
      return;
    }
    tmp = mkdtempSync(join(tmpdir(), 'javai-release-'));
    base = downloadRelease(version, tmp);
  }
  try {
    const baseLib = await import(pathToFileURL(resolve(base)).href);
    console.log(`前：${baseLib.VERSION}（${base}）／ 後：今のソース（${current.VERSION}）`);
    const diffs = compareLibs(baseLib, current);
    for (const d of diffs) {
      console.log(`✗ ${d.name}：${d.fields.join('・')} が違う`);
      if (d.fields.includes('output')) console.log(`    前：${JSON.stringify(d.before.output).slice(0, 200)}\n    後：${JSON.stringify(d.after.output).slice(0, 200)}`);
      if (d.fields.includes('error')) console.log(`    前：${JSON.stringify(d.before.error)}\n    後：${JSON.stringify(d.after.error)}`);
      if (d.fields.includes('stops')) console.log(`    止まる所の数：${d.before.stops.length} → ${d.after.stops.length}`);
      if (d.fields.includes('events')) console.log(`    イベントの数：${d.before.events} → ${d.after.events}`);
    }
    const total = programs().length * 2;
    console.log(diffs.length ? `${diffs.length} 件が違う（全 ${total} 件）。新しい版を出すなら、docs/library.md の変更の記録に書く` : `${total} 件すべて同じ`);
    process.exitCode = diffs.length ? 1 : 0;
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
