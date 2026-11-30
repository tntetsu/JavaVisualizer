/**
 * manual.test.js — マニュアル（manual/manual.html・manual.en.html）の形のテスト（CppVisualizer の写し。Java は 1 サイト）
 *
 * - 本文が参照する画像が、すべてあること（撮り直しの漏れ・名前の書き違い）
 * - 撮った画像が、どちらの言語の本文からも参照されていること（使わない画像を残さない）
 * - ページの中のリンク（#…）の行き先があること。サイトの中の別のページへのリンクが、ビルドが作るページであること
 * - 日本語版と英語版で、節（id）と画像の並び、使える範囲の表の各行のコードの並びが同じこと（片方だけ直した、を見つける。Cpp-HAR-019）
 * - サンプルの数の記述が、samples/samples.json と合っていること
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSamples } from '../scripts/build.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const DIR = join(ROOT, 'manual');
const PAGES = { ja: 'manual.html', en: 'manual.en.html' };
const read = (lang) => readFileSync(join(DIR, PAGES[lang]), 'utf8');

const images = (html) => [...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);

for (const lang of ['ja', 'en']) {
  test(`マニュアル（${lang}）：画像がすべてあり、自分の言語の画像を使う`, () => {
    const srcs = images(read(lang));
    assert.ok(srcs.length > 0);
    for (const src of srcs) {
      assert.match(src, new RegExp(`^manual/${lang}/[\\w-]+\\.png$`), src);
      assert.ok(existsSync(join(DIR, src.replace(/^manual\//, ''))), `${src} がありません`);
    }
  });

  test(`マニュアル（${lang}）：ページの中のリンクの行き先がある`, () => {
    const html = read(lang);
    const have = new Set(ids(html));
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(have.has(id), `#${id} がありません`);
  });

  test(`マニュアル（${lang}）：撮った画像はすべて本文から使われている`, () => {
    const used = new Set(images(read(lang)).map(s => s.split('/').pop()));
    for (const f of readdirSync(join(DIR, lang))) assert.ok(used.has(f), `${lang}/${f} は使われていません`);
  });

  test(`マニュアル（${lang}）：サイトの中の別のページへのリンクは、ビルドが作るページ（index.html・マニュアル）`, () => {
    for (const [, href] of read(lang).matchAll(/href="((?!https?:|#)[^"]+)"/g)) {
      assert.ok(['index.html', ...Object.values(PAGES)].includes(href), `${href} はビルドが作るページではありません`);
    }
  });
}

test('マニュアル：日本語版と英語版で、節と画像の並びが同じ', () => {
  const ja = read('ja'), en = read('en');
  assert.deepEqual(ids(en), ids(ja));
  assert.deepEqual(images(en).map(s => s.split('/').pop()), images(ja).map(s => s.split('/').pop()));
});

// 片方の版だけ直し忘れる（Cpp-HAR-019）：表の行ごとに、書いたコード（<code>…</code>）の並びが同じ
test('マニュアル：日本語版と英語版で、使える範囲の表の各行に書いたコードが同じ', () => {
  const rows = (html) => {
    const i = html.indexOf('<section id="code">'), j = html.indexOf('</section>', i);
    assert.ok(i >= 0, '<section id="code"> がない');
    return [...html.slice(i, j).matchAll(/<tr><td>(?:(?!<\/tr>)[\s\S])*?<\/tr>/g)].map(m => [...m[0].matchAll(/<code>(.*?)<\/code>/g)].map(c => c[1]).join(' '));
  };
  const ja = rows(read('ja'));
  assert.ok(ja.length >= 5, '使える範囲の表の行が読めない');
  assert.deepEqual(rows(read('en')), ja);
});

test('マニュアル：サンプルの数が samples/samples.json と合っている', () => {
  const n = readSamples().samples.length;
  assert.match(read('ja'), new RegExp(`${n}種類のサンプルコード`));
  assert.match(read('en'), new RegExp(`choose from ${n} sample programs`));
});
