# HAR-006: 手元にだけあるもの（ブラウザ・キャッシュ）に頼るテストが、CI で失敗した

- 日付: 2026-11-30
- 状態: 済み

## 起きたこと

ハーネスを写したコミット（`9ac0afa`・`4ac7a91`）を push すると、CI（`npm run coverage:check`）が失敗した。手元では全テストが通っていた。

1. **ブラウザ**：写したハーネスのテスト（画面の取り込みの部品。Cpp-HAR-013・015、HAR-002）が Playwright の Chromium を使う。JavaVisualizer の CI はこれまでブラウザを使うテストがなく、Chromium を入れていなかった。CppVisualizer の CI は入れていたが、CI の手順は写していなかった
2. **キャッシュ**：文書のテスト（`tests/docs.test.js`）が、文書に書いた `tests/.cache/`（本物の Java の結果。HAR-004。git に入らない）を「指すファイルがない」とした。手元にはあるので通っていた

Cpp-HAR-009（手元にだけあるファイルにテストが頼っていた）と同じ種類。CI の失敗の内容は、写した `coverage-check.mjs` が失敗したテストを表示したので（Cpp-HAR-008）、ログだけで分かった。

## 変えた仕組み

- `.github/workflows/deploy.yml`：`npx playwright install --with-deps chromium` を、テストの前に足した
- 続けて、`ubuntu-latest` が ubuntu-26.04 になっていて Playwright 1.60 がブラウザを入れられなかった。CppVisualizer と同じく `ubuntu-24.04` に固定した（ビルドと公開の 2 つのジョブ）
- `tests/docs.test.js`：文書が指すパスのうち、git に入らないもの（`git check-ignore`）は数えない。最初の直しは CI でまた失敗した：`.gitignore` の `tests/.cache/` はディレクトリの形のパターンで、ディレクトリがない所（CI）では名前だけでは当たらない。中のパス（`tests/.cache/x`）でも調べるようにし、手元で `tests/.cache` をよけて確かめた

## 確かめ方

- 直したあとの push で CI が通る
- `tests/.cache` をよけた状態（CI と同じ）で `tests/docs.test.js` が通る

## 教訓

ハーネスを写すときは、テストだけでなく、テストが頼る環境（CI の手順）も写す。`npm run doctor` は手元の点検なので、CI の手順の違いは見つけない。
