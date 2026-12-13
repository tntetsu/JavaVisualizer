# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。java-interpreter 0.1.3〜0.1.5 を公開した。画面の比べの作業ツリーの片付け（HAR-022）を足している）

### 今の状態

- **0.1.3**（`9ca7017`）：スレッド・ADR-022・024〜026 をライブラリに入れた。デッドロック・shutdown() 忘れは `runtime-error`（`'Deadlock'`・`'PoolNotShutdown'`）、ほかのスレッドの例外の 1 行は `stderr`、`flows`・`races` は Go と同じ形（ADR-023 の追記（ライブラリ））。Release `java-interpreter-v0.1.3`、公開 run 49052385952 成功
- **0.1.4**（`f47c2ba`）：ラベルつきの break／continue（[ADR-027](adr/ADR-027-labeled-break-continue.md)。新しいノード型は作らず、ラベルの付いた文に列挙されない `labels`。トレースの形・画面は同じ）。CI run 49054409322 build 成功、Release `java-interpreter-v0.1.4`、公開 run 49054656083 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.4.js` と、最新の `lib/java-interpreter.js` が 0.1.4 なのを確かめた）。田中さん「確認が通ったら push と 0.1.4 の Release まで進めてください」
- **0.1.5**（`9084f48`）：`main` が捕まえられなかった例外で終わっても、本物と同じく、ほかのスレッドが終わるまで動かしてから `main` の例外で終える（画面も同じ。後で進めなくなったら `'Deadlock'` で、main の 1 行は `stderr`。ADR-023 の追記（ライブラリ）例 6、本物との比べ `tests/cases/uncaught_main_with_thread.java`）。0.1.4 と比べて違うのはこの題材だけ。CI run 49056254794 成功、Release `java-interpreter-v0.1.5`、公開 run 49056445326 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.5.js` が 200、最新の `lib/java-interpreter.js` が 0.1.5）。田中さん「確認が通ったら push と 0.1.5 の Release まで進めてください」
- **作業中（コミットしていない）**：田中さん「capture-dom.mjs にも作業ツリーの片付けを足してください」。[HAR-022](harness/HAR-022-dom-leftover-worktree.md)：`scripts/lib/stale-dirs.mjs`（新しい道具）、`capture-dom.mjs` が作業ツリーの名前にプロセスの番号を入れ、起動のときに前の回の残りを片付ける（SIGINT 等でも片付ける）。`tests/harness.test.js` に 3 つ、わざと壊す確認に 2 通り、ハーネスの表（Cpp-HAR-042 の行を写したものへ）。手で kill -9 → 次の起動で片付くのを確かめた。3 つの確認は通った（coverage:check・test:dom は表示が同じ・わざと壊す確認（mutation）41 通り）
- 依頼元（agentic-coding-notes のセッション）に、0.1.3・0.1.4・0.1.5 の済みを知らせた（台帳・比較表は向こうが書く。こちらは変えない）

### 次にやること

1. 確認が通ったらコミット（push は田中さんに尋ねる。CI が走るのはスクリプト・テストを変えたため）
2. 台帳の「まだ」（XR-048・049・052・053）の Java の分は済み。次の作業は田中さんに尋ねる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
