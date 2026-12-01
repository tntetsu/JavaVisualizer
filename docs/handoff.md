# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-012 を直し、Cpp-HAR-025〜027 を読んで写した。setup-java を v5 に）

### 今の状態

- 台帳 XR-012（守る hook が、兄弟のタグの一覧と heredoc の中身を書き換えと読んで止める）を直した：`protect-production.py` を CppVisualizer の直したもの（Cpp-HAR-026）に写し、テストの例も写した。直す前の hook でテストが 2 件失敗することを確かめた。記録は [harness/HAR-008](harness/HAR-008-copy-cpp-har-025-027.md)
- Cpp-HAR-025（読み込み待ち。元はこちらの HAR-002）：待ち続けずに 15 秒で止める `scripts/lib/page-ready.mjs` を写し、`dom-capture.mjs`・`java-page.mjs` で使う。Cpp-HAR-027 はこちらの HAR-007 の写しで、変えるものはない
- Cpp-HAR-024（`test:dom` のキャッシュ）は、コミットされたものを読み、今は写さないことにした（Java の `test:dom` は約 4 分で効き目が小さい。[harness/README.md](harness/README.md) の「写していない」の表）。印は `Cpp-HAR-027`
- わざと壊す確認（mutation）に 2 通り足して 42 通り。ゲート：`coverage:check`・わざと壊す確認（mutation）を通した。`test:dom` は対象のファイルを変えていないので流していない
- JavaVisualizer は利用者の依頼でコミットし（`9d2553c`）、push した。**push していないものはない**。台帳 XR-012 を `status: done` にして、agentic-coding-notes でコミットした（`6d3b658`。その後 push 済み）。利用者の依頼で、agentic-coding-notes の 07 章に残っていた「Java は XR-012 と Cpp-HAR-025〜027 が残っている」と「3つの今の姿」の表を今に合わせてコミットした（`128f455`。利用者の依頼で push した）。JavaVisualizer では、この引継ぎの書き換えをコミットして push した
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま
- CI に「setup-java v4 は古い（Node.js 20）」の注意が出たので、利用者の依頼で `.github/workflows/deploy.yml` を `actions/setup-java@v5` に上げた（`821ee06`。v6 も出ている）。push の CI は通り（run 46548783227）、注意は消えた

### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから。agentic-coding-notes の 07 章のコミット（`128f455`）は push 済み。この引継ぎを直した push の CI も `gh run list` で確かめる
2. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：JavaVisualizer が直す先の「まだ」はない（XR-001・XR-009 は学期後）
3. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）
4. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
