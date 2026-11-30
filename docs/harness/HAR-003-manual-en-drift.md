# HAR-003: 英語のマニュアルだけ、使える範囲の一部が抜けていた

- 日付: 2026-11-30
- 状態: 済み

## 起きたこと

CppVisualizer から `tests/manual.test.js`（Cpp-HAR-019：使える範囲の表の各行に書いたコードの並びが、日本語版と英語版で同じ）を写すと、すぐに失敗した。英語版（`manual/manual.en.html`）の「Statements」「Expressions」の行に、日本語版にある `switch` 式と `yield`、`instanceof` のパターン（`o instanceof String s`）がなかった。Phase 5（ADR-008）で日本語版だけ書き足し、英語版を直し忘れたまま公開していた。CppVisualizer の Cpp-HAR-019 と同じ種類の誤り。

## 変えた仕組み

- 英語版に 2 か所を書き足した
- テストは写したもの（`tests/manual.test.js`。Java は 1 サイト）。わざと壊す確認（mutation）に「日本語版だけ『まだ使えないもの』を直し忘れる」を入れた

## 確かめ方

`tests/manual.test.js` が、直す前に失敗し、直したあとに通る。
