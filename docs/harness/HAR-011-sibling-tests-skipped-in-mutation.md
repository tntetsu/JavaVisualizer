# HAR-011: わざと壊す確認の一時的な作業ツリーから兄弟が見えず、台帳・CppVisualizer を使う文書のテストが飛ばされていた（Cpp-HAR-030 を写す）

- 日付: 2026-12-01
- 状態: 済み（台帳 XR-014）

## きっかけ

GoVisualizer の段階 S で、わざと壊す確認（mutation）が壊し方を見逃し（GoVisualizer の HAR-001）、CppVisualizer が直した（Cpp-HAR-030。台帳 XR-014）。

`tests/docs.test.js` は、台帳（`../agentic-coding-notes/cross-repo`）と CppVisualizer の `docs/harness/` を `ROOT/../` で探し、なければテストを飛ばす（CI・ほかの PC のため）。わざと壊す確認は `/tmp` の下の一時的な作業ツリーでテストを流すので、そこからは兄弟が見えず、次の 3 つのテストが毎回飛ばされて「通った」ことになっていた。

- 文書が参照する台帳の番号（XR-NNN）は、台帳にある
- 台帳の一覧が、項目のファイルと合っている
- CppVisualizer の最新の HAR まで読んだ印がある

こちらの表には、これらを見張る壊し方がなかったので、表に出ていなかった。

## 変えた仕組み

- `tests/docs.test.js`：兄弟を `git rev-parse --git-common-dir`（git の本体の作業ツリー）の隣で探す。一時的な作業ツリーからも本物の台帳と CppVisualizer が見える（PyVisualizer の HAR-009 と同じ書き方）
- `scripts/mutation-check.mjs` に 2 通り：台帳にない番号（XR-999）を引継ぎに書く、CppVisualizer の HAR を読んだ印を古くする（47 通りになった）
- 印を `Cpp-HAR-030` に上げた

## 確かめ方

- 壊し方を足して直す前に流すと、2 通りとも見逃した（`npm run mutation:check -- HAR-011`）。直した後は 2 通りとも見つける。全部の `npm run mutation:check` も通る
- ほかのテストに、兄弟がないときに飛ばすものはない（`skip:` は `tests/docs.test.js` だけ）

## 教訓

「手元にないときは飛ばす」テストは、飛ばされていても通ったように見える。そのテストを見張る壊し方を足して、本当に調べていることを確かめる。
