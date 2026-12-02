/**
 * ui-deep-recursion.test.js — 呼び出しの深さの上限まで再帰しても、画面が動く（HAR-014。Cpp-HAR-033 の写し、台帳 XR-021）
 *
 * CppVisualizer で上限を 3,000 段にして公開したところ、止まらない再帰のあとに画面（JSVisualizer の trace-builder.js の
 * 呼び出しツリー）が深さだけ再帰して JS のスタックを使い切り、ステップ実行の画面に移れなかった（2026-12-02）。
 * エンジンのテストでは見つからない。上限（MAX_CALL_DEPTH）の深さで止まるプログラムを、ブラウザで最後まで進め、
 * 全タブを開いてエラーがないことを確かめる。上限を上げるときは、このテストが通ることを確かめる。
 * ポートは 8167（ほかの画面のテストと並んで動く。ふさがっていたら次のポート）。
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openSite } from '../scripts/lib/java-page.mjs';
import { MAX_CALL_DEPTH } from '../src/engine/interpreter.js';

let site;
before(async () => { site = await openSite({ port: 8167 }); });
after(async () => { await site?.close(); });

test(`HAR-014：止まらない再帰が上限（${MAX_CALL_DEPTH.toLocaleString()} 段）で止まったあとも、画面が最後まで進み、全タブでエラーが出ない`, async () => {
  const code = 'public class Main {\n    static int f(int n) {\n        return f(n + 1);\n    }\n'
    + '    public static void main(String[] args) {\n        System.out.println(f(0));\n    }\n}\n';
  const page = await site.open({ code, end: true, lang: 'ja' });
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, new RegExp(`このツールで扱える深さは ${MAX_CALL_DEPTH.toLocaleString()} 段までです`));
  const steps = text.match(/(\d+) \/ (\d+)/);
  assert.ok(steps && Number(steps[2]) > MAX_CALL_DEPTH, `ステップ実行の画面に移っていない（${steps?.[0]}）`);
  assert.equal(steps[1], steps[2], '最後まで進んでいない');
  const tabs = await page.locator('#view-tabs [data-view]').evaluateAll(els => els.map(e => e.dataset.view));
  assert.ok(tabs.length >= 10, `タブが少ない（${tabs.length}）`);
  for (const tab of tabs) {
    const el = page.locator(`#view-tabs [data-view="${tab}"]`);
    if (!(await el.isEnabled())) continue;
    await el.click();
    await page.waitForTimeout(200);
  }
  assert.deepEqual(page.errors, []);
});
