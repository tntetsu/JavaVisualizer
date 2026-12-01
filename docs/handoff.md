# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-013・XR-014 の JavaVisualizer の側を直し、Cpp-HAR-028〜030 を写した）

### 今の状態

- 台帳 XR-013（共有の agentic-coding-notes・作業ブランチの worktree で `git add -A`・`git commit -a` をすると、ほかのセッションの未コミットの変更まで入れる）の JavaVisualizer の側を直した：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo`（Cpp-HAR-029）を写し、テストの例（止める 10・通す 7）も写した。直す前の hook でテストが失敗することを確かめた。記録は [harness/HAR-009](harness/HAR-009-shared-repo-add-all.md)。CLAUDE.md「他のリポジトリの参照と更新」に 1 行
- 利用者の依頼で Cpp-HAR-028 を写した（HAR-010）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`。文書だけの push では CI が走らない）、`concurrency` の `group` に `github.event_name`（push の CI が公開の手動の実行を取り消さない）。CLAUDE.md「確認を取ること」に進め方。テスト 2 つ（直す前の `deploy.yml` で失敗を確かめた）。`deploy.yml` を変えた push の CI は通った。文書だけの push で CI が走らないことは、まだ GitHub で確かめていない
- ゲート：`coverage:check`・わざと壊す確認（mutation、47 通り）を通した。`test:dom` は対象のファイルを変えていないので流していない
- 利用者の依頼で push した：JavaVisualizer の `7642e9b`（XR-013）・`9917374`（HAR-010）。push の CI は通った（run 46573510802。deploy は手動の実行でないので飛ばした）。agentic-coding-notes も push した。こちらの台帳のコミット `021d64e` は、ほかのセッションが先に push していた。今回の push で出たのは、ほかのセッションのコミット 2 つ（`fda9056` GoVisualizer の地図、`8c041e5` XR-013 を済みに）。PyVisualizer の側も済み、**台帳 XR-013 は `done`**
- 利用者の依頼で台帳 XR-014（Cpp-HAR-030）の JavaVisualizer の側を直した（HAR-011）：`tests/docs.test.js` が台帳と CppVisualizer を `git rev-parse --git-common-dir` の隣で探す（わざと壊す確認の一時的な作業ツリーから見えず、3 つのテストが飛ばされていた）。わざと壊す確認（mutation）に 2 通り。直す前は 2 通りとも見逃し、直した後は見つけた（47 通り）。印は `Cpp-HAR-030`。写したときは CppVisualizer の HAR-030 は作業中だったが、その後コミットされた（`854349e`）
- 利用者の依頼で push した：JavaVisualizer の `82fbd36`（XR-014。CI は通った、run 46575021765）、agentic-coding-notes の `bc6a3af`（Py）・`5619281`（Java）・`4ca455d`（CppVisualizer のセッションのコミット。Cpp・Go の側を済みと書いたもの）。CppVisualizer も HAR-030 をコミットした（`854349e`）。**XR-014 は Cpp・Java・Py の 3 つとも済みと書かれたが、台帳の status は `open` のまま**（閉じるかは利用者に確かめる）
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま

### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる（この引継ぎの書き換えは、HAR-010 の進め方どおり、文書だけなのですぐには push しない）。push・公開は利用者に確認を取ってから
2. 次に文書だけの push をしたとき、`gh run list` で CI が始まらないことを確かめ、[harness/HAR-010](harness/HAR-010-ci-runs-on-docs.md) の「まだ確かめていない」を直す
3. 台帳 XR-014 は 3 つとも済み。利用者がよければ `status: done` にし、`node cross-repo/index.mjs` で一覧を作り直してコミットする。ほかの「まだ」は XR-001・XR-009（学期後）。この引継ぎの書き換えは文書だけなので、次の作業と一緒に push する
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる。ADR を足したら [sources-of-truth.md](sources-of-truth.md) の 2 節の写しの印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
