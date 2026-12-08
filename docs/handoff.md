# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-08。台帳 XR-037：共通コア multilang-core-2026.12.08・JS のエンジン multilang-lezer-2026.12.08.3 に上げる。前は .12.08.2 への上げと HAR-020）

### 今の状態

- **共通コアと JS のエンジンのタグを上げる（jsinterpreter-lezer-fe の 2 回目の依頼）＝ 済み・コミット `d0aec68`・push 済み（田中さんの指示。`bd5e220..d0aec68`）・公開済み（5b6a922 で）**
  - `.github/workflows/deploy.yml` の `INTERP_CORE_REF` を `multilang-core-2026.12.08`（b5d2906）、`INTERP_LEZER_REF` を `multilang-lezer-2026.12.08.3`（4bf89d8）に。CLAUDE.md の「いまの最新は」も（GitHub にタグがあるのを確かめた。手元の `../JSInterpreter-core` はタグと同じ位置）
  - 共通コアの直し：humanStep が、本体の最初のノードが呼び出し式の関数のときに止まらなかった（ADR-003 の追記）・ExecutionError が利用者の toString・getter を呼ばない（ADR-015 の追記）。`capture-dom.mjs --base-core multilang-core-2026.12.07` で比べ、Java の表示は 31 本・2201 件すべて同じ
  - `npm test` 592 件通過。4 つのタグだけのきれいな作業ツリーで CI と同じ手順のビルドが通り、テストは冷えたキャッシュで本物の Java の比較が 15 件落ちたが、流し直すと 183 件通った（重い確認と同時に流した負荷による一時的なもの）
- **一時ディレクトリの漏れを直した（田中さんの指示）＝ コミット `5b6a922`・push 済み（田中さんの指示。`d0aec68..5b6a922`）**：`tests/precedence.test.js`（`/tmp/javavisualizer-prec-*`）と `tests/npe.test.js`（`/tmp/npe-*`）が一時ディレクトリを消していなかった（11-26 から計 224 個・17 MB。中身が `.java` だけなのを確かめて消した）。本物の Java を動かした後に `rmSync` する。キャッシュなしで流しても増えないことを確かめた。`coverage:check` 通過（行 99.1%）・`mutation:check` 39 通り検出
- **HAR-021（Cpp-HAR-041 の写し。台帳 XR-042）＝ コミット `4456521`・push 済み**：`commit-gate.py` の `tag_creates`（画面の作業ブランチのタグの一覧を見るだけの形 `--sort`・`--contains`・`-n5` などを、タグを作る形として止めない）。`tests/harness.test.js` に 1 つ（直す前に落ちるのを確かめた。38 件通過）・わざと壊す確認（mutation）に 2 通り・`docs/harness/HAR-021-tag-listing-misread.md`・README の表と印（Cpp-HAR-041）。文書のテスト 21 件通過。わざと壊す確認も通った。台帳 XR-042 の JavaVisualizer の欄を書いた（agentic-coding-notes の `72aff2b`）
- push の CI 成功（5b6a922、run 47984396765）。**公開済み**（田中さんの指示。run 47984998165 成功、build 3 分 58 秒・deploy 16 秒、5b6a922）。公開版の index.html は手元のビルドと同じ、app.bundle.js はビルドした場所のコメントだけが違う
- 台帳：XR-037 の 2 行（`e6a46f5`・`4a12320`）と XR-042 の JavaVisualizer の欄（`72aff2b`）は、すべて push 済み（依頼元のセッションがまとめて push した。origin/main に入っているのを確かめた）
- 前の作業（`6781383` HAR-020・`aaa52df` エンジン .12.08.2・`bd5e220` 引継ぎ）は push 済み・CI 成功（run 47966896987）。最新の公開は 5b6a922

### 次にやること

1. **CLAUDE.md に「共通コア・JS のエンジンのタグを上げる依頼」の決まりを足した**（田中さんが jsinterpreter-lezer-fe のセッションで文面を決め、このセッションで「その文面で入れてコミット」と指示。4 つのリポジトリで同じ文面。違いは deploy.yml の名前だけ）。コミット済み・**push しない**（依頼元のセッションが田中さんの許可を取って、コミットを名指しして push する）。依頼元に返事を送った
2. 次にタグを上げる依頼が来たら、CLAUDE.md のその決まりに従う（コミットまで尋ねずに進め、push はしない。共通コアが変わるときは、古いタグと新しいタグの共通コアで止まり方を比べる）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

