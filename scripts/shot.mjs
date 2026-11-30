/**
 * shot.mjs — Java 版の 1 つの場面のスクリーンショット（docs/harness-plan.md 3.3 節。CppVisualizer の写し）
 *
 *   node scripts/shot.mjs <サンプル | ファイル.java> [--human N] [--expr N] [--end] [--human-back N] [--tab 名前] [--lang en] [-o 出力.png]
 *
 * 例：node scripts/shot.mjs 14_binary_tree --human 6 --tab memory -o /tmp/claude-xxx/tree.png
 *     node scripts/shot.mjs tests/cases/lambdas_basic.java --end --human-back 1 --tab state
 * 同じ名前の .stdin があれば、入力欄に入れてから実行する。
 * タブの名前：state trace exectrace subst exprtrace colorbox heatmap calltree lifetime controlflow memory objgraph
 * 出力先を省いたら、一時ディレクトリ（javav-shot.png）に書く（リポジトリの直下に置かない。Cpp-HAR-006・014）。
 * ブラウザのエラーがあれば表示し、終了コード 1。誤った使い方（--help・ないサンプル・ないタブ）は、ブラウザを開く前に終了コード 2。
 */
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openSite } from './lib/java-page.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const TABS = ['state', 'trace', 'exectrace', 'subst', 'exprtrace', 'colorbox', 'heatmap', 'calltree', 'lifetime', 'controlflow', 'memory', 'objgraph'];
const USAGE = '使い方：node scripts/shot.mjs <サンプル | ファイル.java> [--human N] [--expr N] [--end] [--human-back N] [--tab 名前] [--lang ja|en] [-o 出力.png]';

const args = process.argv.slice(2);
const opt = (name, def = null) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const target = args[0];
// 名前・ファイルを確かめてから撮る（Cpp-HAR-014：--help をサンプルの名前と読んで、既定の出力先に書いていた）
if (!target || target.startsWith('-')) {
  console.error(USAGE);
  process.exit(2);
}
const sampleFile = join(ROOT, 'samples', `${target}.java`);
if (!existsSync(target) && !existsSync(sampleFile)) {
  console.error(`サンプル・ファイル ${target} がありません（サンプルは samples/ の名前から .java を除いたもの）\n${USAGE}`);
  process.exit(2);
}
if (opt('--tab') && !TABS.includes(opt('--tab'))) {
  console.error(`タブ ${opt('--tab')} はありません。タブの名前：${TABS.join(' ')}`);
  process.exit(2);
}
const file = existsSync(target) ? target : sampleFile;
const stdinFile = file.replace(/\.java$/, '.stdin');
const out = opt('-o', join(tmpdir(), 'javav-shot.png'));
const site = await openSite({ port: 8162 });
const page = await site.open({
  ...(existsSync(target) ? { code: readFileSync(target, 'utf8') } : { sample: target }),
  stdin: existsSync(stdinFile) ? readFileSync(stdinFile, 'utf8') : '',
  human: Number(opt('--human', 0)), expr: Number(opt('--expr', 0)), end: args.includes('--end'),
  humanBack: Number(opt('--human-back', 0)), tab: opt('--tab'), lang: opt('--lang'),
});
await page.screenshot({ path: out });
const step = await page.locator('#step-counter').textContent().catch(() => '');
console.log(`${out}（ステップ ${step?.trim()}）`);
if (page.errors.length) console.log(`ブラウザのエラー：\n  ${page.errors.join('\n  ')}`);
await site.close();
process.exit(page.errors.length ? 1 : 0);
