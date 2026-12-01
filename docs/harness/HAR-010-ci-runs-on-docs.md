# HAR-010: 文書だけの push で CI を走らせない・push の CI が公開を取り消さない（Cpp-HAR-028 を写す）

- 日付: 2026-12-01
- 状態: 済み

## きっかけ

CppVisualizer で、1 回の作業で CI が 3 回ほど走っていた（変更の push、公開の手動の実行、公開の結果を引継ぎに書いた文書だけの push）。また、公開の手動の実行のすぐあとの push のイベントが遅れて届き、push の実行が公開の実行を取り消した（Cpp-HAR-028 とその追記）。

こちらの CI（`.github/workflows/deploy.yml`）も同じ作りだった：文書だけの push でも全テスト（本物の Java との比較を含む）を流し、`concurrency` の `group` が push と手動の実行で同じなので、公開の最中に push すると公開が取り消されうる。利用者の依頼で写した。

## 変えた仕組み

- `.github/workflows/deploy.yml`
  - push の条件に `paths-ignore`（`docs/**`・直下の `*.md`）。変更がすべてこれに当たる push では CI が走らない。文書のテストは、コミットの前に hook（`commit-gate.py`）が手元で流す（Cpp-HAR-022）。ビルドは `docs/`・直下の `*.md` を使わない（確かめた）。マニュアル（`manual/`）は公開するものなので除かない。CLAUDE.md の兄弟のタグは、変えるときに `deploy.yml` も一緒に変わるので CI が走る
  - `concurrency` の `group` に `github.event_name` を足し、push と手動の実行（公開）を別のまとまりにした。push の実行どうし、手動の実行どうしは、これまでどおり新しいほうが古いほうを取り消す
- CLAUDE.md「確認を取ること」：公開の結果を書くだけのコミットはすぐには push せず、次の作業と一緒に出す。公開の手動の実行の最中に push しない

## 確かめ方

- `tests/harness.test.js`（CppVisualizer の 2 つのテストを、Java のファイルの名前に直して写した）：除く条件が `docs/**`・`*.md` だけで、GitHub の照らし合わせ方で、文書だけの push は飛ばし、マニュアル・ソース・テスト・CI の設定・サンプル・`package.json` を含む push は飛ばさないこと。`group` に `github.event_name` があること
- わざと壊す確認（mutation）に 2 通り：マニュアルの push でも走らせない、push の実行が公開の実行を取り消す（45 通りになった）
- 文書だけの push（2026-12-01、`7108b85`・`28a8b45`）で、CI の実行が始まらないことを確かめた（`gh run list` に出ない）。`deploy.yml` を変えた push（`9917374`）とテストを変えた push（`82fbd36`）では走り、通った

## 教訓

確認の仕組みは、強くするだけでなく、要らない所で走らせないことも考える（Cpp-HAR-028 と同じ）。
