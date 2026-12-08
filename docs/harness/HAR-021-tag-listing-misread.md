# HAR-021: タグの一覧を見るだけのコマンドを、タグを作る形と取り違えて止める（Cpp-HAR-041 を写す。台帳 XR-042）

- 日付: 2026-12-08
- 状態: 済み

## きっかけ

GoVisualizer のセッションが、画面の作業ブランチのタグの一覧を見るだけのコマンド `git -C JSVisualizer-multilang tag --sort=-creatordate | head -3` を流したところ、hook（`commit-gate.py`）が「タグを付ける前に兄弟の画面の比べを流してください」と止めた（GoVisualizer の HAR-023。正の CppVisualizer の HAR-041）。

JavaVisualizer の `commit-gate.py` も同じ判定を持っていた。`-l`・`--list`・`-d`・`--delete`・`-v`・`--verify` があるとき（と引数がないとき）だけを一覧の形とみなし、`--sort`・`--contains`・`--points-at`・`-n5` などの一覧の形をタグを作る形として止めていた。止めすぎの誤りで、タグを作る形を通す誤りではない。一時ディレクトリの漏れを直すコミットの前に、文書のテスト（HAR-001 の印）が Cpp-HAR-041 が増えたことを知らせたので読んだ。

## 変えた仕組み

- `.claude/hooks/commit-gate.py`：`tag_creates(args)` を CppVisualizer の版から写した（違いは HAR の番号の書き方だけ）。タグの名前（選択肢でない引数）があり、一覧の形の選択肢がないときだけ、タグを作る形とみなす。値を次の引数に取る選択肢（`-m`・`-F`・`-u`・`--contains` など）の値は、タグの名前とみなさない
- `tests/harness.test.js`：止めた形そのもの・`--contains HEAD`・`--points-at HEAD`・`-n5`・引数なしは通し、`-m "x y" <名前>`・`-a -m x <名前> HEAD`・`-f <名前>` は止める
- `scripts/mutation-check.mjs`：わざと壊す確認（mutation）に 2 通り（一覧の形の選択肢を見ない・選択肢の値を名前とみなす）
- 印を `Cpp-HAR-041` に上げた

## 確かめ方

新しいテストは、直す前の hook では失敗し、直した後は通る。わざと壊す確認の 2 通りをテストが見つける。

## 教訓

止める形を「許す形の一覧以外すべて」で決めると、許す形の数え漏れがそのまま止めすぎになる。作る形の特徴（名前がある・一覧の選択肢がない）で決める。
