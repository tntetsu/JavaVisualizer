# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-034：わざと壊す確認を変わった通りだけ流す。前は XR-030）

### 今の状態

- **XR-034 の写し（利用者の依頼、2026-12-07。正は Cpp-HAR-036・コミット 3b308c5。こちらは [HAR-017](harness/HAR-017-mutation-changed-only.md)）＝ 済み・コミット済み（`ed939b3`、利用者の確認を取った）・push 済み（利用者の指示。CI の run 47730228931 成功）**：
  `scripts/mutation-check.mjs`（通りごとの印・既定は変わった通りだけ・`--all`・`--status`）、`commit-gate.py`（`MUTATION_PATHS` をやめ `mutation_status`）、`harness-stamp.mjs`（`mutation` を外した）、`handoff-show.py`（全部を流してから 1 日で知らせる）、`tests/harness.test.js`（4 つ足し commit-gate のテストを直した。33 件通る）、わざと壊す確認に 6 通り（6 通りすべて検出、65 秒）。HAR-017・`docs/harness/README.md`（印 Cpp-HAR-036）・CLAUDE.md のルーチン。文書のテスト通る
  - 重い確認（利用者の合図の後。GoVisualizer の重い処理の後）：`mutation:check -- --all` 62 通りすべて検出（4 つ並べて 388 秒。印に `fullAt`）、`coverage:check` 通過（122 秒。行 99.1%）。「壊す場所が見つからない」はなし。CI（run 47730228931）は成功（build 成功、deploy は手動の実行だけなので飛ばした）。この行の更新は、まだコミットしていない（文書だけ）
  - 台帳 XR-034 には書かない（すべての写しの後に CppVisualizer のセッションでまとめる）。報告に「HAR の番号・コミット・--all の通りの数と時間」を書く
- 利用者の指示「XR030 を進めてください」。前の作業（XR-024 総称・XR-022/023 ハーネス。`e20187d`・`64f2b4e` を push 済み、CI 成功、**公開はまだ**）
- **XR-030（Java の分は済み、`102fde9` を 2026-12-05 に push。CI（新しいタグ、run 47487590107）成功）**：[ADR-016](adr/ADR-016-common-core-depth.md)
  - このリポジトリの `trampoline.js`・`write-tracking.js` を消し（`git rm` 済み）、`drive`・`TrackingRecorder`・`TrackedMap`・`noteHeapWrite` を `js-interpreter/core` から取る。テストの import も直した
  - 移す前と後の 74 本のトレースが同一性の形まで同じ（新しい `scripts/compare-traces.mjs`。控えは scratchpad の traces-before.json）
  - 深さの上限 `MAX_CALL_DEPTH` 1,200 → **2,000 段**（田中さんが選んだ。3,000 段だと止まらない再帰 7 形のうち 4 つが最大ステップ数 50,000 に先に当たる）。ADR-016 例 1・2 を足し、1,200 段で失敗を確かめた
  - CI の参照：`multilang-core-2026.12.04`・`multilang-2026.12.05`（`deploy.yml`・CLAUDE.md）
  - マニュアル日英の上限・CLAUDE.md・開発計画書・ADR-013/014 の注記・印を ADR-016 に
  - ゲート：`npm test` 全件、coverage:check（行 99.1%）、test:dom（31 本・2,201 件が同じ）、わざと壊す確認（mutation、56 通り）、`tests/ui-deep-recursion.test.js`（2,000 段）を通した。
    古い画面 `multilang-2026.11.30.2`・共通コア `multilang-core-2026.12.01` と比べても 31 本・2,201 件の表示が同じ
- 台帳（agentic-coding-notes）：XR-030 に Java の進み具合を書き足して push（残りは PyVisualizer なので open のまま）。Java に関係する open の項目は、ほかに XR-001・XR-009（学期後）、XR-022・XR-023（Java の分は済み、残りは PyVisualizer）
- **公開済み**（2026-12-05、利用者の指示。手動の実行 run 47488000204 成功。サイトの bundle に 34_generics と `MAX_CALL_DEPTH = 2e3` があることを確かめた）
- 引継ぎの更新のコミットも push 済み（利用者の指示。文書だけなので CI は走らない）。手元に出ていないコミットはない

### 次にやること

1. JavaVisualizer で進められる台帳の項目は、ほかにない（XR-001・XR-009 は学期後。XR-034 の台帳への記入は CppVisualizer のセッションでまとめる）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
