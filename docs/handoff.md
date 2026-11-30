# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-11-30。ハーネス・コンテキストの層を CppVisualizer から写した）

### 今の状態

- [harness-plan.md](harness-plan.md) の段階 A〜D と 3.5 節を行い、利用者の確認を取って push した（すべて push 済み。CI は通った）。利用者の依頼でワークフローを手動で実行して公開した（run 46414998967。公開したサイトで 01・31・33 のサンプルを最後まで実行し、ブラウザのエラー 0 件）。結果は計画書の 6 節、記録は [harness/README.md](harness/README.md)（HAR-001〜007）
- ゲート：全テスト 510 件・`coverage:check`・`test:dom`（30 本・2130 件が同じ）・わざと壊す確認（mutation、40 通り）を通し、印がそろっている
- 画面のタグを `multilang-2026.11.30.2` に上げた（CI と CLAUDE.md）。`capture-dom.mjs --base-visualizer multilang-2026.11.26.2` で Java の表示が変わらないことを確かめた
- `4ac7a91` の push で CI が失敗した（Chromium がない・ubuntu-26.04・`tests/.cache/` を探した。HAR-006）。3 回直して、`12af2b5` で CI が通った
- 本物の Java の結果を `tests/.cache/` に残すようにした（HAR-004）。全テストは 2 回目から十数秒
- 利用者の依頼で、セッションの始まりに引継ぎの「0. 最新」を表示する SessionStart の hook `handoff-show.py` を足した（HAR-007）。書く側（Stop の hook）と合わせて、頼まなくても続きができる
- agentic-coding-notes：07 章に 2.2 節（JavaVisualizer の再点検）、台帳に XR-011。XR-010 の直す先から JavaVisualizer を外した。どれも push 済み

### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから
2. この引継ぎが、セッションの始まりに自動で表示されたかを確かめる（SessionStart の hook `handoff-show.py`。HAR-007。このセッションで足したので、まだ本物のセッションの始まりでは試していない）
3. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：XR-010（ポートの衝突）の Java の側は済み（直す先は PyVisualizer だけにした）。XR-011（取り込みの読み込み待ち）は CppVisualizer で直す
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）。CppVisualizer に HAR-007（引継ぎを始まりに表示する）を入れるかは、向こうのセッションで決める。Cpp-HAR-024（`test:dom` のキャッシュ）は読んだが、向こうがコミット前だったので写していない（[harness/README.md](harness/README.md) の「写していない」の表）
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
