# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-08。台帳 XR-037：共通コア multilang-core-2026.12.08・JS のエンジン multilang-lezer-2026.12.08.3 に上げる。前は .12.08.2 への上げと HAR-020）

### 今の状態

- **共通コアと JS のエンジンのタグを上げる（jsinterpreter-lezer-fe の 2 回目の依頼）＝ 済み・コミット済み（このコミット）。push はまだ**
  - `.github/workflows/deploy.yml` の `INTERP_CORE_REF` を `multilang-core-2026.12.08`（b5d2906）、`INTERP_LEZER_REF` を `multilang-lezer-2026.12.08.3`（4bf89d8）に。CLAUDE.md の「いまの最新は」も（GitHub にタグがあるのを確かめた。手元の `../JSInterpreter-core` はタグと同じ位置）
  - 共通コアの直し：humanStep が、本体の最初のノードが呼び出し式の関数のときに止まらなかった（ADR-003 の追記）・ExecutionError が利用者の toString・getter を呼ばない（ADR-015 の追記）。`capture-dom.mjs --base-core multilang-core-2026.12.07` で比べ、Java の表示は 31 本・2201 件すべて同じ
  - `npm test` 592 件通過。4 つのタグだけのきれいな作業ツリーで CI と同じ手順のビルドが通り、テストは冷えたキャッシュで本物の Java の比較が 15 件落ちたが、流し直すと 183 件通った（重い確認と同時に流した負荷による一時的なもの）
- 見つけたこと（直していない）：`tests/precedence.test.js` が `/tmp/javavisualizer-prec-*` を消さず、11-26 から 73 個残っている。直すかは田中さんに聞く
- 台帳 XR-037：1 行足してコミットする（**push しない**。依頼元のセッションが、4 つそろったら田中さんの許可を取って 1 回にまとめる）。前の行の `e6a46f5` も push していない
- 前の作業（`6781383` HAR-020・`aaa52df` エンジン .12.08.2・`bd5e220` 引継ぎ）は push 済み・CI 成功（run 47966896987）。公開はしていない（2026-12-08 の 4b53559 が最新の公開）

### 次にやること

1. 台帳に 1 行足してコミット（push しない）→ 依頼元のセッション（jsinterpreter-lezer-fe）に返事
2. このリポジトリの push・公開は田中さんの許可を取る（表示は変わらない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

