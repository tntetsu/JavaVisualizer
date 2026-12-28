# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-28。深い再帰の画面のテストを単独で流す形（HAR-023、台帳 XR-066）を写して push した。java-interpreter は 0.1.7 まで公開済み。残っている作業はない）

### 今の状態

- **HAR-023（台帳 XR-066 の Java の分）＝ 済み・コミット `28ea29e`・push 済み（CI run 52249549280 の build 成功）**：田中さん「XRを読んで進めてください」「確認が通ったらコミットして push まで進めてください」。深い再帰の画面のテストを単独で流す形を CppVisualizer の HAR-043 から写した（[HAR-023](harness/HAR-023-deep-recursion-alone.md)）。変えたもの：`scripts/lib/alone-tests.mjs`・`scripts/test.mjs`（新しい）、`coverage-check.mjs`・`harness-stamp.mjs`・`mutation-check.mjs`・`commit-gate.py`・`package.json`・`tests/harness.test.js`・CLAUDE.md・ハーネスの README。ハーネスと文書のテスト 52 件は通った。3 つの確認（`--defer-alone`）と `npm run test:alone` も通った（表示は 35 本・2485 件同じ、わざと壊す確認（mutation）44 通り）。公開はしていない（表示は変わらない）。台帳 XR-066 は、4 つのリポジトリとも済んだので done にした（`41de18e`。push 済み）
- **わざと壊す確認（mutation）の全部の通り**：2026-12-28 16:47 に流し終え、110 通りすべてを見つけた（5 分 53 秒。前は 12-08）。田中さん「わざと壊す確認の全部の通りを流してください」
- **0.1.3**（`9ca7017`）：スレッド・ADR-022・024〜026 をライブラリに入れた。デッドロック・shutdown() 忘れは `runtime-error`（`'Deadlock'`・`'PoolNotShutdown'`）、ほかのスレッドの例外の 1 行は `stderr`、`flows`・`races` は Go と同じ形（ADR-023 の追記（ライブラリ））。Release `java-interpreter-v0.1.3`、公開 run 49052385952 成功
- **0.1.4**（`f47c2ba`）：ラベルつきの break／continue（[ADR-027](adr/ADR-027-labeled-break-continue.md)。新しいノード型は作らず、ラベルの付いた文に列挙されない `labels`。トレースの形・画面は同じ）。CI run 49054409322 build 成功、Release `java-interpreter-v0.1.4`、公開 run 49054656083 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.4.js` と、最新の `lib/java-interpreter.js` が 0.1.4 なのを確かめた）。田中さん「確認が通ったら push と 0.1.4 の Release まで進めてください」
- **0.1.5**（`9084f48`）：`main` が捕まえられなかった例外で終わっても、本物と同じく、ほかのスレッドが終わるまで動かしてから `main` の例外で終える（画面も同じ。後で進めなくなったら `'Deadlock'` で、main の 1 行は `stderr`。ADR-023 の追記（ライブラリ）例 6、本物との比べ `tests/cases/uncaught_main_with_thread.java`）。0.1.4 と比べて違うのはこの題材だけ。CI run 49056254794 成功、Release `java-interpreter-v0.1.5`、公開 run 49056445326 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.5.js` が 200、最新の `lib/java-interpreter.js` が 0.1.5）。田中さん「確認が通ったら push と 0.1.5 の Release まで進めてください」
- **HAR-022**（`dfebea8`。push した。CI run 49057817733 build 成功）：田中さん「capture-dom.mjs にも作業ツリーの片付けを足してください」。[HAR-022](harness/HAR-022-dom-leftover-worktree.md)：`scripts/lib/stale-dirs.mjs`（新しい道具）、`capture-dom.mjs` が作業ツリーの名前にプロセスの番号を入れ、起動のときに前の回の残りを片付ける（SIGINT 等でも片付ける）。`tests/harness.test.js` に 3 つ、わざと壊す確認に 2 通り、ハーネスの表（Cpp-HAR-042 の行を写したものへ）。手で kill -9 → 次の起動で片付くのを確かめた。3 つの確認は通った（coverage:check・test:dom は表示が同じ・わざと壊す確認（mutation）41 通り）
- **タグの上げ（2026-12-15）＝ 済み・コミット `63a4795`・push 済み（依頼元のセッションが push した。CI run 49484500469 成功）**：共通コアを `multilang-core-2026.12.15`、JS のエンジンを `multilang-lezer-2026.12.15` に上げた（JSInterpreter の feature/js-lezer のセッション「XR-060 他言語とのレベル統一」の依頼。台帳 XR-060・XR-037）。古い共通コアと比べ、プログラム 345 本の停止点・ステップ数・出力・エラーの文面・トレースは違い 0 件、表示は 35 本・2485 件同じ、タグだけの作業ツリーで CI と同じ手順が通る（1 回目は負荷の高いときに本物の java が 5 本起動に失敗し、流し直して通った）。coverage:check・わざと壊す確認（mutation）2 通りも通過。台帳 XR-037 の 1 行（`4302a05`）も push 済み。公開はしていない（表示は変わらない）
- **タグの上げ（2026-12-27）＝ 済み・コミット `a075e39`・push 済み（依頼元のセッションが田中さんの許可を取って push した。CI run 52126305113 成功）**：JS のエンジンだけを `multilang-lezer-2026.12.27`（8e60ac0。台帳 XR-063）に上げた（JSInterpreter-lezer のセッション「progress.md の XR」の依頼）。共通コア（`.12.15`）・画面（`deploy.yml` は `multilang-2026.12.12`）はそのまま。JS の then・catch の `this` が本物の Node と同じになるのを新旧のタグで確かめた。Java のサイトの 80 ファイルは新旧のエンジンで同じ。タグだけの作業ツリーで CI と同じ手順が通り、coverage:check・わざと壊す確認（mutation）2 通りも通過（test:dom は、サイトのファイルが同じなので流していない）。台帳 XR-037 の 1 行（`573f78a`）も push 済み
- **0.1.6**（`61131a1`）：田中さん「XR-065 の Math.addExact を始めて」（前のセッションは下調べの途中でクラッシュし、2026-12-28 に続きから始めた）。`Math` の `addExact`・`subtractExact`・`multiplyExact`・`incrementExact`・`decrementExact`・`negateExact`・`toIntExact`・`absExact` を足し、`ArithmeticException` の日本語の説明をメッセージに合わせて書き分け、`Math::max` などのメソッド参照が「型 Math が見つかりません」で止まるのを直した。題材は `tests/cases/math_exact.java`・`uncaught_add_exact.java`・`tests/compile-errors/math_*.java`、説明は `tests/value-model.test.js`、わざと壊す確認に 1 通り。3 つの確認は 1 回通った（表示は 35 本・2485 件同じ、わざと壊す確認（mutation）22 通り）。その後、版を 0.1.6 に上げ（`version.js`・README・`library.md` の日英の変更の記録・`lib/example.html`）、`compare-lib-release.mjs` で 0.1.5 と違うのは新しく動く 2 本だけなのを確かめ、3 つの確認も流し直して通った。田中さん「確認が通ったらコミットして push まで進めてください」「CI が通ったら 0.1.6 の Release と公開まで進めてください」。push 済み（`9da2b7c` まで。CI run 52128909969 の build 成功）、Release `java-interpreter-v0.1.6`、公開 run 52129248048 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.6.js` が Release と同じ、最新の `lib/java-interpreter.js` が 0.1.6 で、`Math.addExact` が動くのを確かめた）。台帳 XR-065 を済みにした（`014562d`。push 済み）。
- **0.1.7**（`b3e0030`）：田中さん「Math の引数の検査も足してください」。`check.js` の表 `MATH_METHODS` で `Math` の全メソッドの引数の数・型・戻り値の型を決め、`null` のラッパー型は例外にした。`floorMod(long, int)` が `int` を返すように直した。題材は `tests/cases/math_arg_types.java` と `tests/compile-errors/math_*.java`（12 本）、わざと壊す確認に 2 通り。関わるテスト 870 件は通り、3 つの確認は 0.1.7 で通った（表示は 35 本・2485 件同じ、わざと壊す確認（mutation）23 通り）。版を 0.1.7 に上げ、変更の記録（日英）を書き、`compare-lib-release.mjs` で 0.1.6 と違うのは新しい題材 1 本だけなのを確かめた。Cpp-HAR-043 は読んだ印だけ上げた（田中さん「印だけ上げて公開へ」。深い再帰の画面のテストがこちらでも時間切れになったら写す）。田中さん「0.1.7 の Release と公開まで進めてください」。push 済み（`6d43b13` まで。CI run 52131501629 の build 成功）、Release `java-interpreter-v0.1.7`、公開 run 52131721965（公開版の `lib/java-interpreter-0.1.7.js` が Release と同じで、最新の `lib/java-interpreter.js` が 0.1.7 なのを確かめた）。引継ぎもコミットして push した（文書だけなので CI は走らない）
- 依頼元（agentic-coding-notes のセッション）に、0.1.3・0.1.4・0.1.5 の済みを知らせた（台帳・比較表は向こうが書く。こちらは変えない）

### 次にやること

1. 画面に新しいタグ `multilang-2026.12.15`（JS の入力欄。JS のプロファイルと文書だけ）ができた。依頼元によると Java の画面は 35 本とも違い 0 で、`VISUALIZER_REF` は急いで上げなくてよい（次に画面のタグを上げるときに一緒に）
2. 台帳の「まだ」に Java で直すものはない。次の作業は田中さんに尋ねる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
