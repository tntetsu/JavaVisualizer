# HAR-020: 共有のリポジトリで、push の許可を取ったあとに足されたコミットまで出ていく（Cpp-HAR-040 を写す）

- 日付: 2026-12-08
- 状態: 済み

## きっかけ

CppVisualizer のセッションが、agentic-coding-notes の出ていくコミットを利用者に見せて push の許可を取ったあと、push までの間に別のセッション（GoVisualizer）が足したコミットまで出ていった（Cpp-HAR-040）。確かめるコマンドと push は別々だったので、HAR-013 の hook（push をほかのコマンドとつなぐと止める）では防げなかった。

JavaVisualizer のセッションも、台帳（agentic-coding-notes）のコミットを push するので、同じことが起きうる。JS のエンジンのタグを上げる作業（台帳 XR-037、2026-12-08）のコミットの前に、文書のテスト（HAR-001 の印）が Cpp-HAR-039・040 が増えたことを知らせたので読んだ。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：CppVisualizer の版を写した（違いは HAR の番号の書き方だけ）。このリポジトリの外の**ブランチの push は、確かめたコミットを名指しした形** `git -C <リポジトリ> push origin <コミット>:main` だけを通す（`unpinned_branch_push`）。行き先だけ・ブランチの名前・`HEAD:main` は止め、今の先頭のコミットを添えて名指しの形を案内する。タグの push（名前がタグ・`refs/tags/`・`--tags`）は中身が変わらないので通す。通したものは、これまでどおり出ていくコミットを見せて確かめる（HAR-013）
- `tests/harness.test.js`：名指ししない形を止め、名指しの形・タグの push を通す例。名前だけのタグの判定は、テストの中で作ったタグ付きのリポジトリ（`TAGGED`）で確かめる（兄弟の `../JSVisualizer-multilang` に頼ると、わざと壊す確認の作業ツリーや CI で結果が変わる。Cpp-HAR-040 の追記）
- `scripts/mutation-check.mjs`：わざと壊す確認（mutation）に 2 通り（判定を外す・行き先だけの push を名指しとみなす）
- CLAUDE.md の「他のリポジトリの参照と更新」に名指しの形を書いた
- 印を `Cpp-HAR-040` に上げた。Cpp-HAR-039（画面の作業ブランチのタグの前の、兄弟の画面の比べ `check-siblings.mjs`）は写さない（README の「写していない CppVisualizer の HAR」）

## 確かめ方

`tests/harness.test.js` の新しい例は、直す前の hook では失敗し、直した後は通る。わざと壊す確認の 2 通りをテストが見つける。

## 教訓

「確かめてから実行する」は、確かめた中身を実行のコマンドに固定しないと、間に入った変化を防げない（ここではコミットの名指し）。
