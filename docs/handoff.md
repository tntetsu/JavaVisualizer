# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-11-30。ハーネス・コンテキストの層を CppVisualizer から写した）

### 今の状態

- [harness-plan.md](harness-plan.md) の段階 A〜D と 3.5 節を行い、コミットした（**push はしていない**。利用者の確認待ち）。結果は計画書の 6 節、記録は [harness/README.md](harness/README.md)（HAR-001〜005）
- ゲート：全テスト 510 件・`coverage:check`・`test:dom`（30 本・2130 件が同じ）・わざと壊す確認（mutation、38 通り）を通し、印がそろっている
- 画面のタグを `multilang-2026.11.30.2` に上げた（CI と CLAUDE.md）。`capture-dom.mjs --base-visualizer multilang-2026.11.26.2` で Java の表示が変わらないことを確かめた。CI ではまだ流していない
- 本物の Java の結果を `tests/.cache/` に残すようにした（HAR-004）。全テストは 2 回目から十数秒

### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push は利用者に確認を取ってから。push したら CI（タグを上げたので、兄弟リポジトリの取得から）が通るかを見る
2. 利用者に確かめること（6.4 節）：agentic-coding-notes の 07 章 2 節の表への書き添え、CppVisualizer の取り込みの読み込み待ち（HAR-002）を台帳に載せるか
3. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）
4. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
