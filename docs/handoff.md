# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-013 の JavaVisualizer の側を直し、Cpp-HAR-028・029 を写した）

### 今の状態

- 台帳 XR-013（共有の agentic-coding-notes・作業ブランチの worktree で `git add -A`・`git commit -a` をすると、ほかのセッションの未コミットの変更まで入れる）の JavaVisualizer の側を直した：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo`（Cpp-HAR-029）を写し、テストの例（止める 10・通す 7）も写した。直す前の hook でテストが失敗することを確かめた。記録は [harness/HAR-009](harness/HAR-009-shared-repo-add-all.md)。CLAUDE.md「他のリポジトリの参照と更新」に 1 行
- 利用者の依頼で Cpp-HAR-028 を写した（HAR-010）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`。文書だけの push では CI が走らない）、`concurrency` の `group` に `github.event_name`（push の CI が公開の手動の実行を取り消さない）。CLAUDE.md「確認を取ること」に進め方。テスト 2 つ（直す前の `deploy.yml` で失敗を確かめた）。文書だけの push で CI が走らないことは、まだ GitHub で確かめていない
- ゲート：`coverage:check`・わざと壊す確認（mutation、45 通り）を通した。`test:dom` は対象のファイルを変えていないので流していない
- JavaVisualizer で 2 つコミットした（XR-013 の `7642e9b` と HAR-010）。**push はしていない**（利用者の確認待ち）。台帳 XR-013 に「JavaVisualizer の側は済み」を書き足し、agentic-coding-notes で名指しの `git add` でコミットした（`021d64e`。**push はしていない**）。XR-013 は PyVisualizer の側が残るので `open` のまま
- CppVisualizer の HAR は 029 まで読み、要るものはすべて写した（印は `Cpp-HAR-029`。024 だけ写さない）
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから
2. push したら、`gh run list` で CI を確かめる（`deploy.yml` を変えたので、この push では走る）。次の文書だけの push で CI が始まらないことも確かめ、[harness/HAR-010](harness/HAR-010-ci-runs-on-docs.md) の「まだ確かめていない」を直す
3. 台帳：JavaVisualizer が直す先の「まだ」はない（XR-001・XR-009 は学期後。XR-013 は PyVisualizer の側だけ）
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる。ADR を足したら [sources-of-truth.md](sources-of-truth.md) の 2 節の写しの印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
