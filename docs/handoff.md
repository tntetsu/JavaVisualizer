# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-12。ADR-020・021 と lib 0.1.2 を公開した。XR-051（ADR-022 java.util.Random）を実装した（コミット `17a2663`。push 済み。ADR-023 は `7ba8bfb`（push していない）。ADR-022 の公開はまだ）。このあとは決めた順番で 1 つずつ）

### 今の状態

- **公開済み**（田中さん「公開してください」）：手動の実行 run 48936514588（`410c85f`）は build・deploy とも成功。サイトと `lib/java-interpreter-0.1.2.js` は 200（CLI は Pages に置かない決まりなので 404 で正しい。Release にある）
- **XR-052（ADR-020）＝ `f054a33`**・**XR-048（ADR-021）＝ `e6264d0`**・**0.1.2 ＝ `410c85f`**：push 済み・CI 成功・公開済み。Release `java-interpreter-v0.1.2` 作成済み
- **台帳**：書き足しは田中さんが agentic-coding-notes のセッションで行う（2026-12-12 の依頼）。こちらの `c3d42e1`（XR-052）・`42f59f2`（一覧の作り直し）は push していない。**XR-048 の Java の分は済み**
- **XR-051（ADR-022）＝ 済み。コミット `17a2663`・push 済み（`410c85f..17a2663`）。CI run 48937863166 成功（build 成功）。公開はまだ**（田中さん「この案のとおり実装してください」。coverage:check 通過・test:dom 32 本・2272 件同じ・わざと壊す確認（mutation）27 通りすべて検出）：`builtins.js` の `createRandom`（48 ビットの線形合同法。`nextInt`・`nextInt(上限)`・`nextInt(下限, 上限)`・`nextLong`・`nextDouble`・`nextBoolean`・`nextGaussian`・`setSeed`）、`Collections.shuffle(list[, rnd])`（`collections.js`）、`check.js` の `RANDOM_METHODS`・`randomCallType`・`new Random` の検査・`shuffle` の検査、`interpreter.js` の `new Random`。テスト：`tests/random.test.js`（`tests/tools/RandomEcho.java`。12 の種 × 各メソッド・上限・shuffle を本物と比べて一致）、`tests/cases/random_seeded.java`・`uncaught_shuffle_null.java`、compile-errors 7 種、ADR-022 例 1〜4（直す前のコードで 4 つとも失敗を確かめた）、わざと壊す確認（mutation）の通りを 2 つ足した。`npm test` 792 件通過。文書：ADR-022 を採用に、写しの印を ADR-022 に、README・マニュアル日英・development-plan・CLAUDE.md・library.md 日英（Known Limitations から外した。**`Math.random()` は実行ごとに変わる、という前からの誤りも直した**：実際は種 42 で毎回同じ）
- **XR-051 の Java の分は済み**（台帳への書き足しは田中さん）
- **XR-053（スレッド）＝ 扱う範囲と見せ方を決めた（田中さん「その案のとおりで進めてください」。★1 止まる所だけで切り替え・★2 競合の候補の印（案 a）・★3 段階 1／2／扱わない・★4 見出しは本物の名前と止まっているスレッドの変数も描く）。`docs/adr/ADR-023-threads.md` を採用にし、写しの印を ADR-023 に、README 日英の「まだ使えないもの」と development-plan に書いた。実装（段階 1）はまだで、いつ始めるかは田中さんに尋ねる**（XR-053 の台帳の項目そのものは「決める」なので、Java の分の判断は済み）
- 2・3 の順番（田中さん「その順番で進めてください」）：XR-051 Random（済み）→ XR-053 スレッドの範囲と見せ方の案（ADR の提案だけ）→ `Arrays.deepToString`・`Arrays.asList`（ADR）→ `new Scanner("1 2")`（ADR-005 の追記）→ `flatMap`（ADR-011 の追記）→ 総称のインターフェース（ADR）→ ワイルドカード（ADR）→ 1 行の例外で終わるメソッドの比較（比べる道具だけ）

### 次にやること

0. ADR-022 の公開（手動の実行）は田中さんに尋ねてから
1. **ADR-024（`Arrays.asList`・`Arrays.deepToString`）＝ 済み（田中さん「この案のとおり実装してください」。コミット `127606c`。push していない）**：`values.js` の `makeAsList`（配列を指す Proxy）・`javaCloneHook`、`collections.js` の `asListMethod`、`iterators.js`・`interpreter.js`（instanceof ArrayList）、`builtins.js` の asList・deepToString、`check.js`（型・`inference variable T`・deepToString の引数）、`java.js`（欄 `a` のオブジェクトで見せる）、`TraceStates.java`（`Arrays$ArrayList`）。テスト：cases 3 本・compile-errors 3 本・ADR-024 例 1〜4（直す前のコードで 4 つとも失敗を確かめた）、わざと壊す確認（mutation）の通り 2 つ。`npm test` 808 件通過。ADR-024 は採用、写しの印は ADR-024。**変数のビューは案の `[z, y, c]` にできず `Arrays.asList{a: {…}}` になる（ADR に書いた。田中さんに伝えた）**。coverage:check 通過（Proxy の守りの行のテストを `tests/value-model.test.js` に足した）・test:dom 32 本・2272 件同じ・わざと壊す確認（mutation）29 通りすべて検出。**`new Scanner("1 2")`（ADR-005 の追記）＝ 済み（田中さん「この案のとおり実装してください」。コミットした。push していない。coverage:check 通過・test:dom 32 本・2272 件同じ・わざと壊す確認（mutation）27 通りすべて検出）**：`interpreter.js`（文字列なら Scanner ごとの新しい読む元。null は本物と同じ NPE）、`check.js`（引数は System.in か String。`new Scanner(null)` は `reference to Scanner is ambiguous`）、cases 2 本（`.stdin` つき）・compile-errors 3 本・「ADR-005 追記 例」3 つ（直す前のコードで失敗を確かめた）、わざと壊す確認（mutation）の通り 1 つ、マニュアル日英・development-plan。`npm test` 822 件通過。コミット `1ff89f3`（push していない）。**`flatMap`（ADR-011 の追記）＝ 済み（田中さん「この案のとおり実装してください」。コミットした。push していない。coverage:check 通過・test:dom 32 本・2272 件同じ・わざと壊す確認（mutation）20 通りすべて検出）**：`streams.js` の flatMap、`check.js`（flatMap の型と誤り・`ofElemType`（`List.of(List.of(1, 2), List.of())` と `Stream.of(x, x * 10)` の要素の型）・`List::stream` などの型の名前のメソッド参照）、cases 1 本・compile-errors 2 本・「ADR-011 追記 例」3 つ（直す前のコードで失敗を確かめた）、わざと壊す確認（mutation）の通り 1 つ、README・マニュアル日英・development-plan。`npm test` 831 件通過。比較表の flatMap は ○ になる（台帳への書き足しは田中さん）。**ADR-025（総称のインターフェース・総称クラスの継承。★1 は案 a）＝ 実装・文書は済み、3 つの確認を流している（コミットはまだ）**：`generics.js` の `superTypeArgs`・`superView`、`check.js`（呼び出し・実装の検査・推論・ラムダ式の入れる先）、`interpreter.js`（フレームの名前、**ラムダ式の値の `default` メソッドを前は本体を呼んでいた誤り**も直した。総称でなくても誤っていた）、cases 3 本・compile-errors 5 本・ADR-025 例 1〜3（直す前のコードで 3 つとも失敗を確かめた）、わざと壊す確認（mutation）の通り 2 つ。`npm test` 850 件通過。ADR-025 は採用、写しの印は ADR-025。マニュアル日英の「まだ使えないもの」に残っていた `flatMap` も外した。**次はワイルドカードの ADR の案**
2. 次にタグを上げる依頼が来たら、CLAUDE.md の決まりに従う（コミットまで尋ねずに進め、push はしない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
