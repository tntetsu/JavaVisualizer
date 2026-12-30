/**
 * java-page.mjs — Java 版のサイトを配信し、ある場面まで進めて、あるタブを開く（scripts/shot.mjs が使う。CppVisualizer の c-page.mjs の写し）
 *
 *   const site = await openSite();                     // ビルドして配信し、ブラウザを開く
 *   const page = await site.open({ sample: '14_binary_tree', human: 6, tab: 'memory' });
 *   const page = await site.open({ code: 'public class Main { … }', end: true, humanBack: 1, tab: 'memory' });
 *   await site.close();
 *
 * 場面：human（「人」の単位で進める回数）、expr（式の単位）、end（最後まで）、humanBack（そこから「人」の単位で戻る回数）、
 * lang（表示の言語 'ja' | 'en'）、stdin（入力欄に入れる文字列）
 */
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from '../build.mjs';
import { serveFree } from './serve-free.mjs';
import { waitForCode } from './page-ready.mjs';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const WEB = join(ROOT, 'web');

export async function openSite({ port = Number(process.env.UI_PORT ?? 8161), rebuild = true } = {}) {
  if (rebuild) await build();
  const srv = await serveFree({ servedir: WEB, host: '127.0.0.1', port });   // ふさがっていたら次のポート（Cpp-HAR-023）
  const { ctx } = srv;
  const browser = await chromium.launch();
  let n = 0;
  // 書いたプログラムの一時的な JSON。close() で消す。close() まで行かずに終わったとき（テストの失敗など）は、プロセスの終わりに消す
  // （残すと、テストの後のビルドに混じって公開の成果物に載る。台帳 XR-077）
  const temps = [];
  const removeTemps = () => { for (const f of temps.splice(0)) rmSync(f, { force: true }); };
  process.once('exit', removeTemps);

  async function open({ sample, code, human = 0, expr = 0, end = false, humanBack = 0, tab = null, stdin = '', lang = null, viewport = { width: 1500, height: 950 } }) {
    let json = `/samples/${sample}.json`;
    if (code !== undefined) {
      // 書いたプログラムは、配信している web/samples/ に一時的な JSON として置く（web/ は git に入らない）
      json = `/samples/_shot-${process.pid}-${n++}.json`;
      mkdirSync(join(WEB, 'samples'), { recursive: true });
      temps.push(join(WEB, json));
      writeFileSync(join(WEB, json), JSON.stringify({ title: 'shot', code }));
    }
    const page = await browser.newPage({ viewport });
    page.errors = [];
    page.on('pageerror', e => page.errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
    // 表示の言語（'ja' | 'en'）：画面が読む localStorage の設定（JSVisualizer の i18n.js）を先に入れておく
    if (lang) await page.addInitScript((l) => localStorage.setItem('jsv-lang', l), lang);
    await page.goto(`http://127.0.0.1:${srv.port}/?code=${json}`, { waitUntil: 'networkidle' });
    // ?code= のコードを読み終えるまで待つ（読み終えるとサンプルの選択欄が無効になる。HAR-002）
    await waitForCode(page, `http://127.0.0.1:${srv.port}/?code=${json}`);
    if (stdin) await page.fill('#stdin-input', stdin);
    await page.click('#btn-run');
    await page.waitForTimeout(200);
    const click = async (sel, k) => {
      for (let i = 0; i < k && await page.locator(sel).isEnabled(); i++) await page.click(sel);
    };
    await click('#btn-human-forward', human);
    await click('#btn-expr-forward', expr);
    if (end && await page.locator('#btn-end').isEnabled()) await page.click('#btn-end');
    await click('#btn-human-back', humanBack);
    if (tab) {
      await page.click(`#view-tabs [data-view="${tab}"]`);
      await page.waitForTimeout(300);
    }
    return page;
  }

  return {
    open,
    async close() { await browser.close(); await ctx.dispose(); removeTemps(); process.off('exit', removeTemps); },
  };
}
