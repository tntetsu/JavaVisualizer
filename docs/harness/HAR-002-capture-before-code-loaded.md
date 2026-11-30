# HAR-002: 画面の回帰テストが、サンプルを読み終える前に実行していた

- 日付: 2026-11-30
- 状態: 済み

## 起きたこと

ハーネスを写したあと（HAR-001）、CppVisualizer の取り込みの部品（`scripts/lib/dom-capture.mjs`。表示が落ち着くまで待つ。Cpp-HAR-015）で `npm run test:dom` を流すと、ソースを変えていないのに「30 本のうち 3 本で表示が変わった」と出た。違いを読むと、片方の側が、指定したサンプル（`08_binary_search` など）でなく既定のサンプル（`01_fibonacci`）のコードを実行していた。

画面は `?code=` のサンプルを fetch で読み込み、読み終えるとサンプルの選択欄を無効にする（JSVisualizer の `src/core/exercise-source.js`）。取り込みは、ページの通信が止まった（`networkidle`）すぐあとに実行ボタンを押していた。以前の Java の取り込みは、押したあと決まった時間（300 ms）待っていたので、たまたま目立たなかった。どちらでも、読み込みより先に押すことはありうる。

## 変えた仕組み

- `scripts/lib/dom-capture.mjs`：URL に `code=` があるときは、サンプルの選択欄が無効になる（読み終える）まで待ってから実行する
- `scripts/lib/java-page.mjs`（`scripts/shot.mjs` が使う）も同じく待つ

## 確かめ方

- `tests/harness.test.js`：読み込みが `networkidle` のあとに終わる小さなページで、読み終えたあとのコードを実行すること。待つ行を消すと失敗する（わざと壊す確認（mutation）に入れた）
- 直したあとの `npm run test:dom` で、30 本・2130 件がすべて同じ

## 残り

CppVisualizer の元の部品（`scripts/lib/dom-capture.mjs`。C 版・兄弟の画面の比較が使う）にも同じ待ち方の穴がある。向こうのリポジトリで直す（このセッションからは直さない。利用者に伝えた）。
