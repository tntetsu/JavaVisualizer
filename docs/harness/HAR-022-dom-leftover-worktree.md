# HAR-022: 画面の比べ（capture-dom.mjs）を SIGKILL で止めると、一時的な作業ツリーが残る（Cpp-HAR-042 を読んで、HAR-019 の片付けを写す）

- 日付: 2026-12-13
- 状態: 済み

## きっかけ

CppVisualizer の Cpp-HAR-042 を読んだ：CppVisualizer の画面の比べ（`check-siblings.mjs`）が SIGKILL で止められると、兄弟のリポジトリ（JavaVisualizer も）に一時的な作業ツリーが残っていた。向こうは、起動のときに残りを片付けるように直した。

こちらの画面の比べ（`scripts/capture-dom.mjs`。`npm run test:dom`）にも同じすき間があった。比べる相手（HEAD）を `/tmp/javavisualizer-dom-base-…` に git の作業ツリーとして作り、`exit` のときに消すだけだったので、SIGKILL で止められると作業ツリーが残り、`git worktree list` にも載ったままになる。起動のときの片付け（HAR-019）は、わざと壊す確認（`mutation-check.mjs`）にしか写していなかった。田中さん「capture-dom.mjs にも作業ツリーの片付けを足してください」（2026-12-13）。

2026-12-13 の時点で、残りはなかった（`git worktree list`・`ls -d /tmp/javavisualizer-dom-base-*`）。

## 変えた仕組み

- `scripts/lib/stale-dirs.mjs`（新しい道具。HAR-019 の `staleMutationDirs` を、名前の接頭辞を渡せる形にしたもの）：
  - `staleTempDirs(dirs, prefix, alive)`：名前が接頭辞で始まり、続く番号のプロセスがもういない（または番号のない古い名前の）ものを選ぶ
  - `removeStaleWorktrees(root, prefix)`：git の作業ツリーの一覧と `/tmp` の両方から選んで消し、`git worktree prune` する
- `scripts/capture-dom.mjs`：
  - 作業ツリーの名前に作ったプロセスの番号を入れる（`javavisualizer-dom-base-<pid>-…`）
  - 作業ツリーを作る前に、前の回の残りを片付ける（片付けたら 1 行で知らせる）。ほかのセッションが同時に流している回の作業ツリーは、プロセスが動いているので残す
  - SIGINT・SIGTERM・SIGHUP で止められたときも、配信のサーバー（esbuild）を止めてから抜け、`exit` の片付けで作業ツリーを消す
- `mutation-check.mjs` の片付けはそのまま（動いているものを変えない）

## 確かめ方

- `tests/harness.test.js` の HAR-022 の 3 つ：選び方（動いている回・ほかのリポジトリ・わざと壊す確認のものは残す）、使い捨てのリポジトリで作業ツリーの一覧から消えること、`capture-dom.mjs` が作業ツリーを作る前に片付け、名前にプロセスの番号を入れること
- わざと壊す確認に 2 通り（動いている回のものまで片付ける・起動のときに片付けない）
- 手で：`node scripts/capture-dom.mjs --only 14_binary_tree` を作業ツリーができた所で `kill -9` すると、`/tmp/javavisualizer-dom-base-<pid>-…` が作業ツリーの一覧に残った。次に起動すると片付き、比べは最後まで通った。`kill -INT` では、その場で片付いた（終了コード 130）
