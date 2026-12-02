# HAR-013: 共有のリポジトリで、出ていくコミットを確かめずに push する（Cpp-HAR-032 を写す）

- 日付: 2026-12-02
- 状態: 済み

## きっかけ

CppVisualizer のセッションが、agentic-coding-notes の push を「状態を見る・log を見る・push」を 1 つのコマンドにして行い、GoVisualizer のセッションがまだ push していなかったコミットまで push した（Cpp-HAR-032）。出ていくコミットの一覧は同じコマンドの中で出たので、見たときにはもう push が済んでいた。

JavaVisualizer のセッションも、同じ日に agentic-coding-notes を同じ形（`git log --oneline origin/main..HEAD; git pull -q --rebase && git push …`）で push していた（台帳 XR-016・XR-018 を閉じたとき）。出ていったのは 2 回とも自分のコミットだけだったが、pull で入ったコミットがまだ push されていないものなら、同じことが起きた。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：CppVisualizer の新しい版を写した（違いは HAR の番号の書き方だけ）。このリポジトリの外での `git push` を、ほかのコマンド（`cd` を除く）とつなぐと止める。push だけのコマンドなら、確かめるときの理由に、出ていくコミット（`git log --oneline @{u}..HEAD`）の一覧を出す
- `tests/harness.test.js` に、上の 2 つのコマンドを含む例。わざと壊す確認（mutation）に 1 通り（48 通り）
- CLAUDE.md の「他のリポジトリの参照と更新」に 1 文
- 印を `Cpp-HAR-032` に上げた

## 確かめ方

直す前の hook では新しいテストが失敗し、直した後は通る。わざと壊す確認の全体も通る。

## 教訓

確かめるための表示（出ていくコミット）と、取り消せない操作（push）は、別のコマンドにする。表示を読んでから決める。
