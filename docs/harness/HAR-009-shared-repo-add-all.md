# HAR-009: 共有のリポジトリでの git add -A・git commit -a を止める（Cpp-HAR-029 を写す）

- 日付: 2026-12-01
- 状態: 済み（台帳 XR-013）

## きっかけ

2026-12-01、CppVisualizer のセッションが、台帳を済みにするとき `cd ../agentic-coding-notes` で `git add -A && git commit` を実行した。作業ツリーには、agentic-coding-notes で起動したセッションが、田中さんの「コミットしてよいか」の返事を待って置いていた未コミットの変更（9 ファイル）があり、それが台帳の題のコミットに入って push された（agentic-coding-notes `9053279`。台帳 XR-013）。

このリポジトリのセッションも、台帳を済みにするときなどに agentic-coding-notes でコミットする。作業ブランチの worktree（`../JSVisualizer-multilang`・`../JSInterpreter-core`）も、ほかの言語のセッションと同じ作業ツリーを使う。同じことが起こりうるが、こちらの hook も止めていなかった。CppVisualizer が hook を直した（Cpp-HAR-029）ので、写した。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：CppVisualizer の `strip_heredocs`・`bulk_stage_in_other_repo` と、`main` の呼び出しを写した。このリポジトリの外（`cd` の先・`git -C` の先）で、ファイルを名指ししないでコミットに入れる操作を止める（deny）
  - `git add -A`・`--all`・`-u`・`--update`・`.`・`:/`・`*`、ディレクトリを指した `git add <ディレクトリ>`
  - `git commit -a`・`-am`・`--all`
  - 名指しの `git add cross-repo/XR-NNN-….md` は通す。このリポジトリの中は、これまでどおり（コミットの前は `commit-gate.py` が見る）。heredoc の中身はコマンドと読まない
- CLAUDE.md「他のリポジトリの参照と更新」に 1 行（hook を指す）

## 確かめ方

- `tests/harness.test.js`：CppVisualizer の例（止める 10 例・通す 7 例）を写した
- 直す前の hook では、足したテストが失敗する（確かめた）
- わざと壊す確認（mutation）に 1 通り：共有のリポジトリの `git add -A` を止めない（43 通りになった）

## 教訓

共有の作業ツリーでは、`git status` に見える変更が自分のものとは限らない。守る hook は「運用中のリポジトリ」だけでなく、「ほかのセッションと共有している作業ツリー」も守る。
