# HAR-001: ハーネスを CppVisualizer から写した

- 日付: 2026-11-30
- 状態: 済み

## きっかけ

agentic-coding-notes の 07 章の要件で点検すると、JavaVisualizer は C3（引継ぎ）・C4（正の文書）を満たさず、H3（ルールを仕組みで強制する）・H4（失敗からハーネスを直す）が部分的だった（[harness-plan.md](../harness-plan.md) 1 節）。CppVisualizer は、同じ要件を 21 件の失敗（CppVisualizer の HAR-001〜021）を経て仕組みにしていた。

## 変えた仕組み

CppVisualizer のハーネスを写し、Java の構成に合わせて直した（[harness-plan.md](../harness-plan.md) 3 節。2 節の方針により、作り直さない）。

- hooks（`.claude/hooks/`）：`protect-production.py`・`command-guard.py`・`cross-repo-ledger.py`（`REPO = "JavaVisualizer"`）・`handoff-gate.py`・`commit-gate.py`
- 権限（`.claude/settings.json`）：`git push`・`gh workflow run` などを人に確かめる。台帳 `../agentic-coding-notes/cross-repo` に書ける
- 印（`scripts/harness-stamp.mjs`）、わざと壊す確認（`scripts/mutation-check.mjs`、`scripts/lib/worktree-overlay.mjs`）、文書のテスト（`tests/docs.test.js`・`tests/manual.test.js`）、`scripts/doctor.mjs`・`scripts/shot.mjs`
- 引継ぎ（`docs/handoff.md`）・正の文書（`docs/sources-of-truth.md`）

**写したファイルの中の HAR の番号**は、CppVisualizer の番号を `Cpp-HAR-NNN` と書く（このリポジトリの HAR と区別する）。どの失敗を受けた仕組みかは、CppVisualizer の `docs/harness/` を読む。

**写しの印**：[README.md](README.md) の先頭の `<!-- 反映済み: Cpp-HAR-NNN -->` は、CppVisualizer のどの HAR まで読んで、こちらに要るかを決めたか。CppVisualizer に HAR が増えたら読んで、要るものを写し、印を上げる。

## Java の構成に合わせて直したこと

- CI のファイルは `.github/workflows/deploy.yml`。CLAUDE.md のタグの書き方（「いまの最新は」）に合わせて、一致のテストを書いた
- 印の対象（`coverage`・`test-dom`・`mutation`）は Java のファイルの並び（`samples/` の直下、`src/lang/java.js` など）
- 兄弟の画面の比較（CppVisualizer の `scripts/check-siblings.mjs`）は写さない。画面の作業ブランチにタグを付けるときは、CppVisualizer の印（`../CppVisualizer/.harness/siblings.json`）を照らし合わせる（画面のソースのハッシュなので、どちらのリポジトリから見ても同じ）
- わざと壊す確認の壊し方は、Java の過去の失敗（Phase 0〜5 の報告書・コミット）から選び直した

## 確かめ方

`tests/harness.test.js`（止める例・通す例）。印を求める hook は、本物の操作でも止まることを確かめた（CppVisualizer の Cpp-HAR-010 の教訓）。
