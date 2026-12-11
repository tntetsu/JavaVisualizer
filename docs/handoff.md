# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-11。ADR-017 インタープリター単体（java-interpreter 0.1.0）の実装。前は ADR-017 の採用 `7e78e7f`）

### 今の状態

- **ADR-017 の実装＝ コミット済み・push していない**（田中さん「実装を進めてください」）。PyVisualizer の写し：`src/lib/`（`java-interpreter.js`・`to-json.js`・`version.js` 0.1.0）、`scripts/build-lib.mjs`・`lib-releases.mjs`・`compare-lib-release.mjs`・`lib/unreleased.mjs`、`scripts/run.mjs` を表の層の上に書き直し（既定は英語。`tests/debugger.test.js` は `--lang ja` を渡す）、`lib/example.html`、`tests/library.test.js`（34 件通過。ブラウザも）、`docs/library.md`・`library.en.md`、build.mjs・deploy.yml（公開のときだけ Release の版に置き換える）・doctor・.gitignore（`dist/`）・直下の一覧・わざと壊す確認（mutation）12 通り、README（日英）・sources-of-truth・CLAUDE.md・harness README・development-plan の行
  - エンジンの変更は欄だけ：`JavaSyntaxError.english`、例外の `javaMessage`・`javaLoc`、`javaClass` を `Main$E` の形に（使うのはライブラリだけ）、`runJava` が `runtime` を返す、`rt.bctx.write` が `rt.recorder` を見る
  - 実装で ADR-017 を変えた（本文に書いた）：`result` を渡してもハッシュの数は `?`（トレースの値は複製）、`types` はイベントに `env` の名前だけ、ラムダは `name`・ストリームは `class`
  - 英語の文面は、エラーになる 122 件で画面の英語と同じ（入れ子の例外の名前を除く）
  - `test:dom`：31 本・2201 件すべて同じ（画面は変わらない）。`mutation:check`：62 通りすべて検出。`coverage:check`：古い登録 9 件を外し、`internal-error` の 2 行のうち 1 行はテストを足し（`Arrays.sort(a, 0, 1)`）、1 行は理由を登録した。流し直して通過（行 99.3%・関わる 12 通りを検出）。ライブラリのテスト 36 件
- **エンジンの抜けを 4 つ見つけた（Known Limitations に書いた。直すかは田中さんに尋ねる）**：入れ子の例外の名前が画面で `Main.E`（本物は `Main$E`）／入れ子のクラスから外の static フィールドを名前だけで読むとコンパイルエラー／`Arrays.sort(a, from, to)` が internal-error／`Set.iterator()` がない

### 次にやること

0. push・Release `java-interpreter-v0.1.0`（`node scripts/build-lib.mjs --release` で作り、`gh release create`）・公開（Pages の `lib/` が Release の版になる）は、そのたびに田中さんの確認を取る
1. エンジンの抜け 4 つを直すかを田中さんに尋ねる。PyVisualizer の multilang-plan.md の 8 節への書き足し（ADR-017 の「あとでやること」）も許可を取ってから
2. 次にタグを上げる依頼が来たら、CLAUDE.md の決まりに従う（コミットまで尋ねずに進め、push はしない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

