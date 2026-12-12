# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-12。ADR-020・021 と lib 0.1.2 を公開した。XR-051（ADR-022 java.util.Random）を実装した（コミット前。3 つの確認の結果待ち）。このあとは決めた順番で 1 つずつ）

### 今の状態

- **公開済み**（田中さん「公開してください」）：手動の実行 run 48936514588（`410c85f`）は build・deploy とも成功。サイトと `lib/java-interpreter-0.1.2.js` は 200（CLI は Pages に置かない決まりなので 404 で正しい。Release にある）
- **XR-052（ADR-020）＝ `f054a33`**・**XR-048（ADR-021）＝ `e6264d0`**・**0.1.2 ＝ `410c85f`**：push 済み・CI 成功・公開済み。Release `java-interpreter-v0.1.2` 作成済み
- **台帳**：書き足しは田中さんが agentic-coding-notes のセッションで行う（2026-12-12 の依頼）。こちらの `c3d42e1`（XR-052）・`42f59f2`（一覧の作り直し）は push していない。**XR-048 の Java の分は済み**
- **XR-051（ADR-022）＝ 実装した（田中さん「この案のとおり実装してください」）。コミットしていない**：`builtins.js` の `createRandom`（48 ビットの線形合同法。`nextInt`・`nextInt(上限)`・`nextInt(下限, 上限)`・`nextLong`・`nextDouble`・`nextBoolean`・`nextGaussian`・`setSeed`）、`Collections.shuffle(list[, rnd])`（`collections.js`）、`check.js` の `RANDOM_METHODS`・`randomCallType`・`new Random` の検査・`shuffle` の検査、`interpreter.js` の `new Random`。テスト：`tests/random.test.js`（`tests/tools/RandomEcho.java`。12 の種 × 各メソッド・上限・shuffle を本物と比べて一致）、`tests/cases/random_seeded.java`・`uncaught_shuffle_null.java`、compile-errors 7 種、ADR-022 例 1〜4（直す前のコードで 4 つとも失敗を確かめた）、わざと壊す確認（mutation）の通りを 2 つ足した。`npm test` 792 件通過。文書：ADR-022 を採用に、写しの印を ADR-022 に、README・マニュアル日英・development-plan・CLAUDE.md・library.md 日英（Known Limitations から外した。**`Math.random()` は実行ごとに変わる、という前からの誤りも直した**：実際は種 42 で毎回同じ）
- **XR-051 の Java の分は、コミットしたら済み**（台帳への書き足しは田中さん）
- 2・3 の順番（田中さん「その順番で進めてください」）：XR-051 Random（済み）→ XR-053 スレッドの範囲と見せ方の案（ADR の提案だけ）→ `Arrays.deepToString`・`Arrays.asList`（ADR）→ `new Scanner("1 2")`（ADR-005 の追記）→ `flatMap`（ADR-011 の追記）→ 総称のインターフェース（ADR）→ ワイルドカード（ADR）→ 1 行の例外で終わるメソッドの比較（比べる道具だけ）

### 次にやること

0. coverage:check・test:dom・わざと壊す確認（mutation）の結果を読む → ADR-022 をコミット（表示は変わらないはず）→ push は田中さんに尋ねる
1. 次の XR-053（スレッド）の ADR の案（提案だけ）を出す
2. 次にタグを上げる依頼が来たら、CLAUDE.md の決まりに従う（コミットまで尋ねずに進め、push はしない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
