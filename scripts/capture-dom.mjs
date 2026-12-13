/**
 * capture-dom.mjs — Java 版の画面の表示を、変更の前と後で比べる（画面の回帰テスト）
 *
 * 比べる相手（既定は最後のコミット HEAD）を一時的な作業ツリー（git worktree）にビルドし、今の作業中のソースのビルドと並べて、
 * 全サンプル × ステップの位置（最初・「人」で 5 回・式で 3 回・「人」でさらに 15 回・最後）× 全タブの、
 * ビューの HTML・コード表示・ステップの表示・エラー表示・コンソールを比べる。
 *
 *   node scripts/capture-dom.mjs                         HEAD と、今の作業中のソースを比べる（npm run test:dom）
 *   node scripts/capture-dom.mjs --base <コミット・タグ>   比べる相手を変える（例：--base HEAD~3）
 *   node scripts/capture-dom.mjs --only 28_hash_map,32_lambdas   一部のサンプルだけ
 *   node scripts/capture-dom.mjs --base-visualizer multilang-2026.11.26.2   比べる相手だけ、画面（../JSVisualizer-multilang）の
 *                                                       そのタグでビルドする（画面のタグを上げても Java の表示が変わらないことの確認）
 *   node scripts/capture-dom.mjs --base-core multilang-core-2026.11.25.2   比べる相手だけ、共通コア（../JSInterpreter-core）の
 *                                                       そのタグでビルドする（共通コアのタグを上げたときの Java の表示の違いの確認。台帳 XR-016）
 *   node scripts/capture-dom.mjs --dump <dir>           違いのあったサンプルの前後の記録（場面ごとの HTML 全体）を <dir>/<id>.json に書く
 *   node scripts/capture-dom.mjs --perturb              今の側だけ文字の幅をわざと変える（正規化がレイアウトの違いを吸収できるかの確認用）
 *
 * 表示を意図して変えたときは、出てきた違いが意図どおりかを読んで確かめる（違いがあれば終了コード 1）。
 * 矢印・図の座標や幅（px）は、文字の幅で変わるので、比べる前に取り除く（normalize）。何が・どの順に・どんな文字・
 * どの class で表示されるかを比べ、どこに描かれるかは比べない。
 * 基準をファイルとして置かないのは、全サンプルで 35 MB ほどになり、表示を変えるたびに git の履歴が大きくなるため。
 * タブを切り替えたら、表示が落ち着くまで待ってから取り込む（lib/dom-capture.mjs。CppVisualizer の写し、Cpp-HAR-013・015）。
 * 全サンプルを HEAD と比べ終わったら、確かめたソースの印（.harness/test-dom.json、表示が変わったサンプルの数も）を書く。
 * コミットの前に hook（.claude/hooks/commit-gate.py）が照らし合わせる。npm test には入れていない。
 */
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from './build.mjs';
import { hashOf, writeStamp } from './harness-stamp.mjs';
import { captureScenes, compareRecords, normalize } from './lib/dom-capture.mjs';
import { serveFree } from './lib/serve-free.mjs';
import { removeStaleWorktrees } from './lib/stale-dirs.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const BASE = arg('--base') ?? 'HEAD';
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const PERTURB = process.argv.includes('--perturb');
const BASE_VISUALIZER = arg('--base-visualizer');
const BASE_CORE = arg('--base-core');
const DUMP = arg('--dump');

export { normalize };

// ── 比べる相手のビルド（一時的な作業ツリー） ─────────────────────────────────────

// 前の回が SIGKILL で止められて残した作業ツリーを片付ける（名前に作ったプロセスの番号を入れる。HAR-022・Cpp-HAR-042）
const DOM_PREFIX = 'javavisualizer-dom-base-';
for (const dir of removeStaleWorktrees(ROOT, DOM_PREFIX)) console.log(`前の回が残した作業ツリーを片付けた：${dir}`);
const baseDir = mkdtempSync(join(tmpdir(), `${DOM_PREFIX}${process.pid}-`));
const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
console.log(`比べる相手：${BASE}（${git('rev-parse', '--short', BASE)}）をビルドしています…`);
git('worktree', 'add', '--detach', baseDir, BASE);
const cleanup = () => { try { git('worktree', 'remove', '--force', baseDir); } catch { rmSync(baseDir, { recursive: true, force: true }); } };
process.on('exit', cleanup);
// 配信のサーバー（esbuild）。止められたときも止めてから抜ける（下の serve。Cpp-HAR-017）
const servers = [];
// 止められたときも片付ける（SIGINT・SIGTERM・SIGHUP。exit で作業ツリーを消す。SIGKILL は次の起動のときに片付ける。HAR-022）
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, async () => {
    for (const ctx of servers) { try { await ctx.dispose(); } catch { /* もう止まった */ } }
    process.exit(130);
  });
}
// 兄弟のリポジトリの古いタグを、読むだけで取り出す（git archive。兄弟のリポジトリには何も書かない）
const extract = (repo, tag, dir) => {
  mkdirSync(dir);
  execFileSync('sh', ['-c', 'git -C "$1" archive "$2" | tar -x -C "$3"', 'sh', repo, tag, dir]);
};
const replaced = {};   // node_modules の名前 → 比べる相手だけに使う古いタグの置き場
if (BASE_VISUALIZER) {
  // 依存（node_modules）と、git に入っていない JS のエンジンの bundle は、今の画面のものを使う
  const jsv = join(ROOT, '../JSVisualizer-multilang');
  const oldJsv = join(baseDir, '.base-visualizer');
  extract(jsv, BASE_VISUALIZER, oldJsv);
  symlinkSync(join(jsv, 'node_modules'), join(oldJsv, 'node_modules'));
  copyFileSync(join(jsv, 'web/interpreter.bundle.js'), join(oldJsv, 'web/interpreter.bundle.js'));
  replaced['js-visualizer'] = oldJsv;
  console.log(`比べる相手の画面：${BASE_VISUALIZER}`);
}
if (BASE_CORE) {
  // Java のエンジンが読むのは共通コア（src/core）だけで、共通コアは依存を持たない
  const oldCore = join(baseDir, '.base-core');
  extract(join(ROOT, '../JSInterpreter-core'), BASE_CORE, oldCore);
  replaced['js-interpreter'] = oldCore;
  console.log(`比べる相手の共通コア：${BASE_CORE}`);
}
if (!Object.keys(replaced).length) {
  symlinkSync(join(ROOT, 'node_modules'), join(baseDir, 'node_modules'));
} else {
  mkdirSync(join(baseDir, 'node_modules'));
  for (const f of readdirSync(join(ROOT, 'node_modules'))) {
    symlinkSync(replaced[f] ?? join(ROOT, 'node_modules', f), join(baseDir, 'node_modules', f));
  }
}
try {
  execFileSync('node', ['scripts/build.mjs'], { cwd: baseDir, stdio: ['ignore', 'ignore', 'pipe'] });
} catch {
  // 画面（../JSVisualizer-multilang）は作業ツリーのまま読むので、画面の側が変わると、比べる相手の古いビルドの道具では
  // ビルドできないことがある（JS のエンジンの代わりに出す名前が足りない、など。HAR-018・Cpp-HAR-038）。そのときだけ、
  // 今のビルドの道具でビルドし直す。エンジン・言語プロファイル・サンプルは比べる相手のまま
  console.log('比べる相手の scripts/build.mjs ではビルドできないので、今の scripts/build.mjs でビルドします');
  copyFileSync(join(ROOT, 'scripts/build.mjs'), join(baseDir, 'scripts/build.mjs'));
  execFileSync('node', ['scripts/build.mjs'], { cwd: baseDir, stdio: ['ignore', 'ignore', 'inherit'] });
}
const baseIds = JSON.parse(execFileSync('node', ['-e', 'import("./scripts/build.mjs").then(m => console.log(JSON.stringify(m.readSamples().samples.map(s => s.id))))'], { cwd: baseDir }).toString());

console.log('今の作業中のソースをビルドしています…');
const codes = await build();
// 配信のサーバー（esbuild）は、抜ける前に必ず止める。止めずに process.exit すると esbuild のプロセスが残り、ポートと
// 標準出力のパイプを握ったままになる（npm run test:dom | tail が終わらない・次の実行がポートを使えない。Cpp-HAR-017）
// ポートがふさがっていたら次のポートを使う（ほかのリポジトリのセッションと同時に動かせるように。台帳 XR-010、Cpp-HAR-023）
const serve = async (dir, port) => {
  const srv = await serveFree({ servedir: join(dir, 'web'), host: '127.0.0.1', port });
  servers.push(srv.ctx);
  return srv;
};
const before = await serve(baseDir, Number(process.env.PORT ?? 8128));
const after = await serve(ROOT, before.port + 1);
const browser = await chromium.launch();

/** 1 本のサンプルの、全位置 × 全タブの表示を記録する（lib/dom-capture.mjs。表示が落ち着くまで待つ） */
let unsettled = 0;
async function capture(port, id, perturb) {
  const r = await captureScenes(browser, `http://127.0.0.1:${port}/?code=/samples/${id}.json`, { perturb });
  unsettled += r.unsettled;
  return r.record;
}
const compare = (id, a, b) => compareRecords(a, b);

const ids = codes.map(c => c.id).filter(id => !ONLY || ONLY.has(id));
const hashAtStart = hashOf('test-dom');   // 確かめるソース（途中で変わったら印を書かない。Cpp-HAR-004）
let changed = 0, added = 0, total = 0;
for (const id of ids) {
  if (!baseIds.includes(id)) { added++; console.log(`+ ${id}：新しいサンプル（比べる相手がない）`); continue; }
  const a = await capture(before.port, id, false);
  const b = await capture(after.port, id, PERTURB);
  total += Object.keys(b).length;
  const d = compare(id, a, b);
  if (d) changed++;
  if (d && DUMP) { mkdirSync(DUMP, { recursive: true }); writeFileSync(join(DUMP, `${id}.json`), JSON.stringify({ before: a, after: b })); }
  console.log(`${d ? '✗' : '✓'} ${id}${d ? `：${d} 件が違う` : ''}${b.pageerrors ? `（ブラウザのエラー：${b.pageerrors.split('\n')[0]}）` : ''}`);
}
await browser.close();
// 全サンプルを HEAD と比べたら、確かめたソースの印を書く（違いの数も残す。コミットの前に hook が照らし合わせる）
if (!ONLY && !PERTURB && !BASE_VISUALIZER && !BASE_CORE && BASE === 'HEAD') {
  if (hashOf('test-dom') === hashAtStart) {
    writeStamp('test-dom', { changedSamples: changed, compared: ids.length - added, records: total }, hashAtStart);
    console.log('印を書いた（.harness/test-dom.json）');
  } else {
    console.log('確かめている途中でソースが変わったので、印は書かない（もう一度流す）');
  }
}
if (unsettled) console.log(`（表示が落ち着かないまま取り込んだ場面：${unsettled}）`);
console.log(changed ? `${ids.length - added} 本のうち ${changed} 本で表示が変わった（意図した変更かを確かめる）` : `${ids.length - added} 本・${total} 件の表示がすべて変更前と同じ${added ? `（新しいサンプル ${added} 本は比べていない）` : ''}`);
for (const ctx of servers) await ctx.dispose();
process.exit(changed ? 1 : 0);
