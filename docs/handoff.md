# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-02。台帳 XR-018：評価器をトランポリンにし、正しい再帰を深くまで動かす）

### 今の状態

- 前の作業（台帳 XR-016。共通コアの参照を `multilang-core-2026.12.01` に上げ、公開した）は済み。記録は [handoff-history.md](handoff-history.md) の先頭
- 台帳 XR-018（正しい再帰が `sum(200)` で止まる）：利用者の判断「当座の直し＋書き換え」「上限 1,200 段」で、評価器をジェネレーター＋駆動役（`src/engine/trampoline.js`。GoVisualizer・CppVisualizer の写し）にした。記録は [ADR-013](adr/ADR-013-evaluator-trampoline.md)
  - 書き換えの前と後で 162 本のトレースを同一性の形まで比べ、161 本が同じ。違う 1 本は `tests/cases/stack_overflow_caught.java`（出力は本物と同じ）
  - `MAX_CALL_DEPTH` 3,000 → 1,200（`main` を含む）。超えたときの説明は「このツールで扱える深さは 1,200 段まで。止まる再帰なら本物はもっと深く動く」
  - 時間：深い再帰のないプログラムは 3.0 → 3.5 秒。`sum(1000)` は Node 6〜7 秒・ブラウザ 10 秒、止まらない再帰はブラウザで 6.6 秒で止まる（前は 0.3 秒）。残りの壁は共通コアの記録の時間（台帳 XR-019）
  - テスト：ADR-013 の例（直す前で失敗を確かめた）、`tests/trampoline.test.js`（駆動役と `yield` の付け忘れ。CppVisualizer の写し。わざと 3 か所消して見つけた）、最大ステップ数の超過を catch しない。マニュアルの日英の「およそ 200 段」を直した。写しの印を ADR-013 に
  - ゲート：`npm test` 524 件、coverage:check、test:dom（30 本・2,130 件の表示がすべて書き換えの前と同じ）、わざと壊す確認（mutation、47 通り）を通した
- CppVisualizer に増えた Cpp-HAR-031（わざと壊す確認の壊す場所が古くなる）を写した（[harness/HAR-012](harness/HAR-012-stale-mutation-targets.md)）：`mutation-check.mjs` が表を export、`tests/harness.test.js` が壊す場所の有無を調べる。印を `Cpp-HAR-031` に
- 上のすべてをコミットした（このコミット）。**push・公開はしていない**（利用者の確認待ち）

### 次にやること

1. 利用者の確認を取って push。CI が通ったら、台帳 XR-018 に Java の側が済みと書く（Go・C/C++・Python は済み。Java で全部そろう）
2. 公開は利用者の確認を取ってから

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
