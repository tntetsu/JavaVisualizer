# 引継ぎの履歴

[handoff.md](handoff.md) の古い「0. 最新」を、新しいものを上にして移しておく所。毎回は読まない（今の状態は handoff.md だけ）。

## 0.1.8 のとき（2026-12-29。台帳 XR-069 の直しと匿名クラス（ADR-028、台帳 XR-075 の Java の分）を実装した。版は 0.1.8。push・Release・公開まで済み。残っている作業はない）

### 今の状態

- 田中さんの依頼：「台帳の XR-069 と、XR-075 の JavaVisualizer の分を進めてください」「push と公開は、その前に私に確認してください」「XR-074 の Java の分は、今回は扱いません」
- **XR-069（`a832fba`）**：エラーなしで違う答えになる 3 つ（`split`・`isWhitespace`・`strip`。同じ仲間の `trim`・`isBlank`・`Scanner`・`parseDouble` の空白も本物と比べた）と、正しいのにエラーになる 5 種類（`>>`・`String args[]`・配列の共変・`(double)` のキャスト・`Long.valueOf`）を直した。空白と正規表現は `src/engine/strings.js`
- **匿名クラス（`6523419`。push 済み）**：[ADR-028](adr/ADR-028-anonymous-classes.md)。見出しは `Main$1 (Greeter)`、とらえた外側の変数はそれを使うメソッドのローカル変数として見せる。新しいノード型はない。`implements Function<…>` なども動く。題材は `tests/cases/anonymous_*.java`・`implements_function.java`・`uncaught_anonymous.java`、誤りは `tests/compile-errors/anon_*.java`
- **題材を足す途中で見つけて、一緒に直した元からの誤り**：`null` の入った `String` の変数の連結（`s + 1`）がコンパイルエラーになる、`NullPointerException` の説明のクラスの名前（`Main$Box.get()`・`java.lang.Comparable.compareTo(Object)`）と `this.x`、インターフェースのメソッドの `public` の付け忘れを見逃す、継いだ総称クラスのフィールドの型
- **確認**：3 つの確認と `npm run test:alone` は通った（表示は 35 本・2485 件同じ、わざと壊す確認（mutation）は新しい 6 通りを含めてすべて見つけた）。`compare-lib-release.mjs` で 0.1.7 と違うのは、新しく足した題材 9 本だけ
- **変数の状態の比較の変更**：`Comparator` を使う題材では `compare` のフレームを比べない（並べ替えが呼ぶ回数と順は本物と違う。前からマニュアルに書いてある）。匿名クラスの、javac が作ったコンストラクタも比べない
- **公開**：田中さん「確認が通ったらコミットして push まで進めてください」「CI が通ったら 0.1.8 の Release と公開まで進めてください」「台帳のコミットも push してください」。CI run 52417417181 の build 成功、Release `java-interpreter-v0.1.8`、公開 run 52418188554 は build・deploy とも成功（公開版の `lib/java-interpreter-0.1.8.js` が Release と同じ、最新の `lib/java-interpreter.js` が 0.1.8 で匿名クラスが動くのを確かめた）。この引継ぎのコミットは push していない（文書だけなので、次の作業と一緒に出す）
- 台帳：XR-069 を済みにし、XR-075 の JavaVisualizer の行にチェックを付けてコミットした（agentic-coding-notes の `223f131`。push 済み）

### 次にやること

1. 見つけたが直していない元からの抜け（扱うかは田中さんに尋ねる）：`@Override` の付け間違いと同じメソッドの二重定義を検査しない、`Iterable` にラムダ式を入れられない、`T extends List<…>` の値のメソッド、代入先からの総称メソッドの型引数の推論（`Comparator<String> c = rev();` で `rev` が `<T extends Comparable<T>>` のとき）、値の `getClass()`
2. 台帳の「まだ」：XR-074 の Java の分（未対応を書き間違いのように知らせる）
3. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に

## 2026-12-28。深い再帰の画面のテストを単独で流す形（HAR-023、台帳 XR-066）を写して push した。java-interpreter は 0.1.7 まで公開済み。残っている作業はない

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

## 2026-12-13。スレッドの段階 2（★8〜★10 は案 a）と画面の `messages`（★6）を push・公開した（`fdb8d98`、run 49039290621））

### 今の状態

- **公開済み（2026-12-13）**：手動の実行 run 49039290621（`fdb8d98`）は build・deploy とも成功。段階 1（`76db90f`）・画面の `messages`（★6。deploy.yml の VISUALIZER_REF は `multilang-2026.12.12`。作業ブランチ `dfecb39` とタグは push 済み）・段階 2 が公開版に出ている。公開版にサンプル 37・38 と ★8 のエラーがあることを確かめた
- **CppVisualizer の `scripts/siblings-accepted.json`** は、`check-siblings --accept` が比べる相手 `.12.11` 用に書き直した（コミットしていない。扱いは CppVisualizer のセッションで決めてもらう、と田中さんに伝えた）
- **スレッドの段階 2（田中さん「このセッションで進めてください。★8〜★10 は案 a で」）＝ 実装してコミットし、push した（`984e301`。田中さん「push してください」。公開はまだ）**：
  - `src/engine/threads.js`：`wait`／`notify`、`ReentrantLock`（`rlock`・`tryLock`・`runlock`）、`CountDownLatch`、`Future`、プール（`newPool`・`submit`・仕事を待つスレッド・`execute` の例外で代わりのスレッド・`shutdown`・`awaitTermination`）、★8 `PoolNotShutdownError`。`Future` の待ちは、仕事が始まった時点で `WAITING (Future of pool-1-thread-1)` に書き換える
  - `objects.js`（`Lock`・`Callable`・`ExecutorService`・`Future`・`CountDownLatch`・`ReentrantLock`・`TimeUnit`・例外 4 つ）、`interpreter.js`（`concurrentMethod`・`monitorMethod`・プールと Future の箱の欄・`closeResource` をジェネレーターに・コレクションのメソッドを競合の候補に）、`check.js`（`Callable`・FI の `throws`・`java.util.concurrent(.locks)` の import・表 7 つ・`Object.hasOwn`）、`maps.js`（★10 `ConcurrentHashMap` の `transfer`・`tryPresize`）、`java-debugger.js`（★8 の文面と英語）
  - **段階 1 からの誤りを 2 つ直した**：ラムダ式の本体の検査例外を外側の `throws` で許していた（`new Thread(() -> Thread.sleep(10))` は本物ではコンパイルエラー）。`tests/tools/state-changes.js` が最初の `start()` の前のイベントを流れ 0 と数えていた
  - テスト：tests/cases の `threads_*` 9 本、compile-errors 8 本、`tests/chm.test.js`（`tests/tools/ChmEcho.java`）、`TraceStates.java`・`state-changes.js`（`<ExecutorService>`・`<Future>`・`CountDownLatch(n)`・CHM）。ADR-023 例 8〜15 を `tests/adr-examples.test.js` に足した（HEAD で 8 つとも失敗を確かめた）。`npm test` 976 件通過
  - サンプル `37_producer_consumer`・`38_thread_pool`（本物と出力が同じことを確かめた。samples.json に登録）
  - 文書：ADR-023（段階 2 を「実装した」に、例の文面を実装に合わせ、「実装で決めたこと（段階 2）」）、README 日英・マニュアル日英（サンプル 35）・library.md 日英（Known Limitations の例を `Semaphore` に）・development-plan・CLAUDE.md
  - わざと壊す確認（mutation）に 5 通り足した（CHM の lastRun・★8・★9・FI の throws・コレクションの競合）
  - coverage:check の 1 回目で、通っていない行が 20 行出た → `tests/cases/threads_lock_wait_timeout.java`（ほかが持つ ReentrantLock を待つ・`wait(ミリ秒)` の時間切れ・`toString`）と compile-errors の `submit_no_args`・`submit_bad_arg` を足し、`concurrentMethod` の受け皿 5 行は理由つきで登録した。**本物との食い違いを 1 件直した**：`ex.submit()` の javac の文面は `submit(no arguments)`（こちらは `submit()` だった）
  - 本物の javac と合わないもの（テストにしていない）：`Future<String> f = ex.submit(() -> 1)` は javac が `inference variable T has incompatible bounds`、こちらは別の文面

### 次にやること

0. **作業中（2026-12-13。田中さん「案 1 で進めてください。--accept はこのセッションで流してください」）**：(a) **済み**：CppVisualizer で `check-siblings.mjs --base multilang-2026.12.11 --only java --accept java=…` を流した（java：35 本・違う 3 本、認めていない違い 0。一覧の java は 36 が 11・37 が 2・38 が 8 場面）。siblings-accepted.json は CppVisualizer にコミットしていない。印（--all）とコミットは CppVisualizer のセッションに任せ、依頼元に知らせた。(b) CI を速くする案 1：`.github/workflows/deploy.yml` に actions/cache で `tests/.cache` を引き継ぐ手順と、使わなかった結果を消す手順を足し、`tests/tools/real-cache.js` は使った結果の更新の時刻を今にする（npm test 988 件通過、消す手順の選び方を手元で確かめた）。coverage:check・わざと壊す確認（mutation。deploy.yml の 2 通り）は通ってコミットした （`4044455`）。push した（`02bdb64` も）。CI run 49042248913 は build 成功（テスト 339 秒。キャッシュがない 1 回目。キャッシュ `real-java-ee61…` 91.6 KiB を残した）。速くなったかは次の実行で見る。手元の coverage:check は、本物の結果あり 72 秒・なし 323 秒（手元の tests/.cache は作り直した。1161 → 480 件）。CI のテストは次から 1〜2 分ほどの見込み（次の push の CI で確かめる）。案 2（公開の実行でテストを省く）はしない
1. スレッドの段階 2 は済んだ。次の作業は田中さんに尋ねる（台帳の「まだ」：XR-048・049・052・053 の Java の分は済み。XR-053 の Python・C++ の扱いは田中さんが決める）。この引継ぎのコミット（文書だけ）は push していない（次の作業のコミットと一緒に出す）
2. 公開までに CI で 3 回落ちた（どれも本物の側の順が CI の遅い機械で変わったもの。こちらの実装の誤りではない）：`threads_executor_close`・`threads_concurrent_hashmap`（`7e00a38`）、本物の java が `/tmp/hsperfdata` の警告を標準出力に混ぜた・サンプル 37（`7cc7eb8`。テストの java に `-XX:-UsePerfData`＝`tests/tools/real-cache.js` の `JAVA_OPTS`）、サンプル 38（`fdb8d98`）。**スレッドの題材を足すときは、本物で仕事の受け取り・鍵の取り合いの順が速さで変わらない形にし、負荷をかけて本物を何回か流して確かめる**
3. 次にタグを上げる依頼が来たら、CLAUDE.md の決まりに従う（コミットまで尋ねずに進め、push はしない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 待ちの説明は画面の短い英語（`WAITING (join Thread-0)` など）にした（田中さんに伝えた）

## 2026-12-12。XR-049 キュー・スタック（ADR-019）を実装し、コミット・push・公開した

#### 今の状態

- **XR-049（`ArrayDeque`・`LinkedList`・`Stack`・`PriorityQueue` と `Queue`・`Deque` の型）＝ 実装済み・コミット `aa20108`・push 済み（田中さんの指示。`fd524ff..aa20108`、`21c994e` も一緒に出た）・CI run 48915864138 成功（build 成功、deploy は push なので走らない）。公開 run 48925004790 成功**（build・deploy とも。田中さん「公開してください」。公開版の index.html と app.bundle.js が 200 で、本体にサンプル 35_queue_bfs と PriorityQueue が入っている）（田中さん「XR-049 から始めてください」→ ADR-019 の案 →「この案のとおり実装してください」）
  - 新しい `src/engine/queues.js`（`ArrayDeque` は本物の環状の配列、`PriorityQueue` は本物のヒープ。並べ替えは写しの上で行って書き戻す。種類ごとの本物のイテレーター）。`check.js`（型の表・`queueCallType`・`checkQueueCtor`・`Collections.sort` は List だけ）、`interpreter.js`（`new`・メソッド・拡張 `for`・`instanceof`・`equals`/`hashCode`）、`iterators.js`、`collections.js`（変えられるかの判定）、`objects.js`（`EmptyStackException`）、`values.js`・`builtins.js`（型・クラスの名前）
  - 中身の持ち方は、案の新しい印 `__jqueue` ではなくリストと同じ `__jlist` に種類を入れた（ADR に理由。利用者に見える違いはない）
  - 途中で見つけた前からの抜け：`Collection<Integer>` の変数の `remove(int の値)` が位置で除いていた → 値で除くように直した
  - テスト：`tests/cases/queues_{basic,algorithms,cme,exceptions,more}.java`・`uncaught_empty_stack.java`、`tests/compile-errors/` に 10 種、ADR-019 例 1〜4（直す前のコードで 4 つとも失敗を確かめた）、`TraceStates.java` に 4 クラスの読み方。サンプル `samples/35_queue_bfs.java`（Data Structures のグループ）
  - 文書：ADR-019（採用）、写し 6 つの印を ADR-019 に（README 日英・マニュアル日英（サンプル 32 種・データ構造の行・見せ方の注意）・計画（Phase 5 の行と 2026-12-12 の段落）・CLAUDE.md の「Java で分かったこと」1 行）。`library.md`・`en` の Known Limitations から 1 行を外し、値の JSON に 1 行
  - `npm test` 694 件通過、test:dom 31 本・2201 件すべて同じ（新しいサンプルは比べる相手なし）、わざと壊す確認（mutation）19 通りすべて検出、coverage:check は `queues_more.java` を足し、守りの 3 行を理由つきで登録して通過
- 範囲の外で気づいたこと：`Arrays.deepToString` がまだない（サンプルで使おうとして気づいた。開発でよく使う）
- 次の作業（田中さん「順にお願いします」：XR-052 → XR-048 → XR-051 → `Arrays.deepToString`）。台帳 XR-049 への書き足しは田中さんが agentic-coding-notes でやる

## 2026-12-11。ADR-018 エンジンの抜けを直す・java-interpreter 0.1.1 の Release・公開。前は ADR-017 の実装

#### 今の状態

- **ADR-017（java-interpreter 0.1.0）は済み**：実装 `02fda95`・push 済み・CI run 48762188517 成功。Release `java-interpreter-v0.1.0`（`02fda95` から）。**公開 run 48768732522 成功**（build・deploy とも）。https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-0.1.0.js・`lib/java-interpreter.js`・`lib/example.html` が 200 で開けることを確かめた
- **ADR-018 エンジンの抜けを直す＝ コミット `896febd`・push 済み（田中さんの指示。`02fda95..896febd`）・CI run 48773870610 は結果待ち**（田中さん「エンジンの抜け 4 つを直してください」）
  - 4 つ：入れ子のクラスの名前を `Main$E` に（`JClass.binaryName`。例外の文面・`toString()` の既定・printf）／入れ子のクラスから外の static のフィールド・メソッドを名前だけで（`objects.js` の `findStaticFieldInScope`・`methodOwnerInScope`。外のインスタンスのものは javac と同じコンパイルエラー）／`Arrays.sort`・`fill` の範囲の形（`builtins.js` の `arrayRange`）／`iterator()`（新しい `src/engine/iterators.js`。画面は `Iterator` の 1 語、状態の比較は両側 `<Iterator>`、JSON は `{type:'iterator'}`）
  - 途中で見つけて直した 4 つ：`list.addAll(位置, …)`（internal-error だった）・`Arrays.fill`／`sort` の引数の数の検査・`to` などモジュールの語を名前に（`parse.js` の `maskModuleWords`）・代入先のない `<>` を引数の型から推論（`check.js` の `diamondFromArg`）
  - テスト：`tests/cases/` に 7 本・`tests/compile-errors/` に 3 本（どれも本物と同じ）、`tests/adr-examples.test.js` に ADR-018 例 1〜4（直す前の HEAD で 4 つとも失敗することを確かめた）。`messages-en.test.js` の正規表現に `$` を許した。`library.test.js` の internal-error のテストは起こす形がなくなったので外し、その行を `coverage-allowlist.json` に理由つきで登録
  - 文書：ADR-018 を書き、写し 6 つの印を ADR-018 に上げた（README（日英）に `Iterator`、マニュアル（日英）の「まだ使えないもの」から `Iterator` を外した、計画の Phase 6 の行と 2026-12-11 の段落、CLAUDE.md の「Java で分かったこと」3 行）。`library.md`・`en` の Known Limitations から 4 行を外し、値の JSON に `Iterator` の行を足した。ADR-017 の抜けの節に「直した」と書いた
  - 文書・ライブラリ・例・英語・ハーネスのテスト 250 件は通過。全テスト（`npm test`）は直す途中で流し、そのあと直した所は個別に通した
  - 3 つの確認：test:dom は 31 本・2201 件すべて同じ（画面は変わらない）。わざと壊す確認（mutation）は 33 通りすべて検出。coverage:check は理由のない行が 2 行出たので、`iterators.js` の届かない `return undefined;` を消し、`tests/compile-errors/iterator_unknown_method.java`（`it.reset()`。本物と同じ 8 行目の cannot find symbol）を足した。古い登録の `values.js` の `return typeof v;` を外した（internal-error の 2 行は、テストから届かないので数え方のぶれと見て残した）。coverage:check の流し直しは通過（行 99.3%・48 行すべて理由つき）。test:dom の流し直しも 31 本・2201 件すべて同じ。コミットした

- **CI run 48773870610（`896febd`）成功**（build 成功、deploy は push なので走らない）
- **0.1.1 ＝ コミット `1eee842`・push 済み（`896febd..1eee842`、田中さんの指示）・CI run 48777548478 成功。公開 run 48797490797 成功（lib/java-interpreter-0.1.1.js が 200 で開ける）。Release `java-interpreter-v0.1.1` を作った（タグは `1eee842`、配布物 2 つ）**（田中さん「push して Release を作ってください」） https://github.com/tntetsu/JavaVisualizer/releases/tag/java-interpreter-v0.1.1
  - `compare-lib-release.mjs` で 0.1.0 と比べたら、全部のトレースが違った。原因は 0.1.0 の値の JSON の抜け：組み込みのメソッドの値に JS のソース（配布物とソースで文字列が違う）、自作のメソッド・`Scanner`・`break`／`yield` の文の印が `unknown`。`to-json.js` で `{type:'method', name}`・`{type:'builtin', name}`、文の印は `value` を書かない（`java-interpreter.js`。`isSignal` を export）に直した。`tests/library.test.js` に「題材に unknown が出ない」テスト
  - 比べる道具が大きいトレースで落ちた（JSON の文字列の上限）→ イベントごとにハッシュへ足す形に直した
  - 3 つの形をそろえて比べると、81 本中 75 本は同じ。違う 6 本は ADR-018 で新しく動くようになったテストのプログラムだけ
  - `version.js` を 0.1.1 に、`library.md`・`en` の変更の記録・値の JSON の表・使い方の例の版（README も）を 0.1.1 に
  - 3 つの確認：test:dom 31 本・2201 件すべて同じ、わざと壊す確認（mutation）21 通りすべて検出、coverage:check は `println(Scanner)` のテスト（`value-model.test.js`）と `String(o)` の登録を足して通過。コミットした

#### 次にやること

1. 文書だけのコミット `7c5f2f9`・`fd524ff` も push 済み（`1eee842..fd524ff`、田中さんの指示。文書だけなので CI は走らない）
2. PyVisualizer の multilang-plan.md の 8 節に書き足し、向こうでコミットした（`10d9b6d`。multilang-plan.md だけを名指し。push はしていない。田中さんの指示）。PyVisualizer の `compare-lib-release.mjs` にも、大きいトレースで落ちる書き方がある（直すのは PyVisualizer のセッション）。こちらの ADR-017・引継ぎの書き足しは `fd524ff`
3. 次にタグを上げる依頼が来たら、CLAUDE.md の決まりに従う（コミットまで尋ねずに進め、push はしない）

## 2026-12-08。台帳 XR-037：画面のタグを上げ、JS のエンジンを feature/js-lezer から作る。前は XR-035・XR-036）

#### 今の状態

- **XR-037（利用者の「進めてください」で着手。PyVisualizer の d647a0e と同じ形）＝ 済み・コミット済み（`4b53559`、利用者が表示の違いを受け入れた）・push 済み（利用者の指示。`6833070..4b53559`、CI の run 47922521862 成功（build 3 分 48 秒、deploy は飛ばした））。公開済み（利用者の指示「CI が通ったら公開して」。run 47923306040 成功、build 5 分 37 秒・deploy 15 秒。公開版の index.html は手元のビルドと同じ、app.bundle.js は node_modules の場所のコメントだけが違う）**
  - `.github/workflows/deploy.yml`：共通コア `multilang-core-2026.12.07`・画面 `multilang-2026.12.07.3`・`INTERP_LEZER_REF: multilang-lezer-2026.12.07.2` を `../JSInterpreter-lezer` に取って `npm ci` してから画面の `build:interp`。master のタグは画面の `npm ci` のため残す（4 つのタグは GitHub にあるのを確かめた）
  - `CLAUDE.md` の「いまの最新は」、`scripts/doctor.mjs`（`../JSInterpreter-lezer` がタグを含むか）、`tests/harness.test.js`（タグと手順の順。直す前に落ちるのを確かめた）
  - 4 つのタグだけのきれいな作業ツリー（スクラッチ。消した）で CI と同じ手順が通り、`npm test` 582 件が通る（`.git` のない写しで落ちた 2 件は、git のリポジトリにすると通る）
  - 表示の比較（`--base-visualizer multilang-2026.12.05 --base-core multilang-core-2026.12.04`）：31 本すべて違う。すべて画面の作業ブランチの意図した変更
    - ヒートマップ 155 件：行の回数はそのまま、点が 700 個増え（bebc727：途切れた文に戻った時刻にも点）、縦線に「実行した」印（fd20c7d・ef5ce2e）。それ以外の違いがないことを機械的に確かめた
    - 32_lambdas の呼び出しツリー 5 件：ラムダ式の引数が `{}` → `ƒ (a, b) -> a + b`（109481c）
    - 34_generics の実行トレース・状態・式 8 件：`Box<String>` が HTML のタグに読まれて `Box<string>{…}</string>` → `Box<String>` と出る（ccb5ae2 のエスケープ）
  - 重い確認（同時に）：`coverage:check` 通過（行 99.1%）、`test:dom`（HEAD と）31 本同じ・印、わざと壊す確認（mutation）`mutation:check` 変わった 35 通りすべて検出。/tmp・git の作業ツリーに残りなし
- 台帳 XR-037 の JavaVisualizer の欄を書いた（agentic-coding-notes の `0514c10`。利用者の指示で、別のセッションの `6067685` と一緒に push した。`b736fd7..0514c10`）
- この引継ぎの更新は、まだコミットしていない（文書だけ。次の作業のコミットと一緒に出す）
- 前の作業（XR-035・XR-036、`148a58d`）は push 済み・CI 成功。前の「0. 最新」は [handoff-history.md](handoff-history.md) の先頭。公開は 2026-12-08 のもの（4b53559）が最新

#### 次にやること

1. JavaVisualizer で進められる台帳の項目は、ほかにない（XR-001・XR-009 は学期後。XR-037 は済み。XR-038 は CppVisualizer 側）
2. この引継ぎの更新も、利用者の指示でコミット・push した（文書だけなので CI は走らない）

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

## 2026-12-07。台帳 XR-035・XR-036 の写し。前は XR-034）

#### 今の状態

- **XR-035・XR-036 の写し（利用者の依頼、2026-12-07。正は Cpp-HAR-037・038 とその追記、コミット 8bf254a・aae21af）＝ 済み・コミット済み（`148a58d`、利用者の確認を取った）・push 済み（利用者の指示。`ed939b3..6833070`、CI の run 47760420981 成功。build 成功、deploy は手動の実行だけなので飛ばした）**
  - [HAR-018](harness/HAR-018-sibling-change-breaks-base-build.md)（XR-036）：`scripts/build.mjs` の `engineStub`（画面が JS のエンジンから読み込む名前を集める。手で足す形にはしない、利用者の指示）、`scripts/capture-dom.mjs`（比べる相手を古い `build.mjs` でビルドできないときだけ今の `build.mjs` で）。手元のビルドは画面の作業ブランチ `5536974` で通るようになった（前は落ちていた）
  - [HAR-019](harness/HAR-019-mutation-leftover-dirs.md)（XR-035）：`scripts/mutation-check.mjs` の `spawnGroup`・`killGroup`・`staleMutationDirs`（接頭辞 `javav-mutation-<pid>-`）。グループごと止まるテストは node → java（JDI）→ 対象の JVM の形で確かめる（親だけ止める形で失敗するのを手で確かめた）
  - `tests/harness.test.js` に 3 つ（36 件通る）、わざと壊す確認に 4 通り。`docs/harness/README.md` の表と印（Cpp-HAR-038）。文書のテスト通る
  - 作業の前の /tmp：`/tmp/javav-mutation-*`・余分な git の作業ツリーはなかった。親のいない java（2026-11-30 に起動した `TraceStates.java … scanner_lines.java` と対象の JVM、2 組）が残っていたので、利用者の確認を取って止めた
- 重い確認（利用者の合図の後、同時に）：`coverage:check` 通過（行 99.1%）、`test:dom`「比べる相手の scripts/build.mjs ではビルドできないので…」が出て 31 本・2,201 件が同じ、`mutation:check`（引数なし）変わった 35 通り（66 通りのうち）すべて検出。流した後の /tmp・git の作業ツリーに残りなし
- この行の更新（引継ぎ）は、まだコミットしていない（文書だけ。次の作業のコミットと一緒に出す）
- 台帳 XR-035・XR-036 には書かない（すべての写しの後に CppVisualizer のセッションでまとめる）。報告に「HAR の番号・コミット・流した通りの数・test:dom の結果・/tmp の残り」を書く
- 前の作業（XR-034、`ed939b3`）は push 済み・CI 成功。公開は 2026-12-05 のものが最新

#### 次にやること

1. JavaVisualizer で進められる台帳の項目は、ほかにない（XR-001・XR-009 は学期後。XR-034〜036 の台帳への記入は CppVisualizer のセッションでまとめる。XR-037 は JSInterpreter 側）

## 2026-12-02。台帳 XR-019：書き込みを数えて、外側のフレームを写さずに済ませる）

#### 今の状態

- 前の作業（台帳 XR-018。評価器のトランポリン・HAR-012・HAR-013、公開済み）は済み。記録は [handoff-history.md](handoff-history.md) の先頭
- 台帳 XR-019（記録の時間が再帰の深さの 2 乗）：利用者の指示「GoVisualizer と同じく、このリポジトリの中で進める。共通化は学期後」で、GoVisualizer の `write-tracking.js`（コミット `5b14985`）を写した。記録は [ADR-014](adr/ADR-014-write-tracking.md)
  - 評価器が配列・フィールド・フィールドの初期化子・組み込みのメソッド（読むだけのものは除く。前と後）・利用者のコードの呼び戻しの前で `noteHeapWrite()` を呼ぶ。Java だけの追加は、try の切り詰めの後の `invalidate()`
  - 追跡あり・なしのトレースが全 163 本で同一性の形まで同じ（`tests/write-tracking.test.js`）。危ない形を集めた `tests/cases/write_tracking_outer.java`（本物とも比べる）。作る途中で `replaceAll` の知らせ忘れを見つけて直した
  - 速さ：ブラウザで `sum(1000)` 10 秒 → 0.3 秒、止まらない再帰 6.6 秒 → 0.25 秒。深さの上限は 1,200 段のまま（最大ステップ数との兼ね合い）。マニュアル日英の「10 秒ほど」を消した
  - テスト：ADR-014 の例（追跡なしで失敗を確かめた）、わざと壊す確認に 3 通り（スコープの壊し方は Java では差が出ないので入れない）。写しの印を ADR-014 に
  - ゲート：`npm test` 532 件＋多すぎる書き込みのテスト、coverage:check、test:dom（30 本・2,130 件が同じ）、わざと壊す確認（mutation、51 通り）を通した
- コミットして、利用者の依頼（「おわったらプッシュしてください」）で push した（`904cffd`）。CI は通った（run 46800419449）。利用者の依頼で公開した（run 46803449132。build・deploy とも成功。公開版の bundle に書き込みの追跡があることを確かめた）

#### 次にやること

1. 台帳 XR-019 に Java の結果を書き、利用者の依頼で push した（agentic-coding-notes の `96a229d` だけを `git push origin 96a229d:main` で）。手元の agentic-coding-notes には、ほかのセッションのまだ push していないコミットが 2 つある（`f483546` XR-020・`17b897a` XR-021）。**それらは push しない**（そのセッションが出す）。利用者「Java のセッションのコミットは push して OK」
2. 台帳 XR-021（深い呼び出しで画面の呼び出しツリーが JS のスタックを使い切る。直す先は JSVisualizer の作業ブランチ）が Java にも関係する。Java の上限 1,200 段は、手元の Chromium で止まる 2,000 段より浅く、1,200 段の止まらない再帰でもページのエラーは 0 件だった。Safari・Firefox は JS のスタックが小さいことがあり、まだ確かめていない
3. 引継ぎのコミットの前に、CppVisualizer に増えた Cpp-HAR-033（上限の深さで画面を動かすテストがない）を文書のテストが知らせたので写した（[harness/HAR-014](harness/HAR-014-ui-deep-recursion.md)。`tests/ui-deep-recursion.test.js`、わざと壊す確認に 1 通り）。カバレッジ・わざと壊す確認（52 通り）を通し、引継ぎと一緒にコミットして push した（`1d5b665`。利用者の依頼。CI は通った、run 46828193690。新しいブラウザのテストも CI で通った）。JavaVisualizer に push していないコミットはない。この行の書き換えだけ作業ツリーに置いている

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

## 2026-12-02。台帳 XR-018：評価器をトランポリンにし、正しい再帰を深くまで動かす）

#### 今の状態

- 前の作業（台帳 XR-016。共通コアの参照を `multilang-core-2026.12.01` に上げ、公開した）は済み。記録は [handoff-history.md](handoff-history.md) の先頭
- 台帳 XR-018（正しい再帰が `sum(200)` で止まる）：利用者の判断「当座の直し＋書き換え」「上限 1,200 段」で、評価器をジェネレーター＋駆動役（`trampoline.js`。GoVisualizer・CppVisualizer の写し。のちに ADR-016 で共通コアへ）にした。記録は [ADR-013](adr/ADR-013-evaluator-trampoline.md)
  - 書き換えの前と後で 162 本のトレースを同一性の形まで比べ、161 本が同じ。違う 1 本は `tests/cases/stack_overflow_caught.java`（出力は本物と同じ）
  - `MAX_CALL_DEPTH` 3,000 → 1,200（`main` を含む）。超えたときの説明は「このツールで扱える深さは 1,200 段まで。止まる再帰なら本物はもっと深く動く」
  - 時間：深い再帰のないプログラムは 3.0 → 3.5 秒。`sum(1000)` は Node 6〜7 秒・ブラウザ 10 秒、止まらない再帰はブラウザで 6.6 秒で止まる（前は 0.3 秒）。残りの壁は共通コアの記録の時間（台帳 XR-019）
  - テスト：ADR-013 の例（直す前で失敗を確かめた）、`tests/trampoline.test.js`（駆動役と `yield` の付け忘れ。CppVisualizer の写し。わざと 3 か所消して見つけた）、最大ステップ数の超過を catch しない。マニュアルの日英の「およそ 200 段」を直した。写しの印を ADR-013 に
  - ゲート：`npm test` 524 件、coverage:check、test:dom（30 本・2,130 件の表示がすべて書き換えの前と同じ）、わざと壊す確認（mutation、47 通り）を通した
- CppVisualizer に増えた Cpp-HAR-031（わざと壊す確認の壊す場所が古くなる）を写した（[harness/HAR-012](harness/HAR-012-stale-mutation-targets.md)）：`mutation-check.mjs` が表を export、`tests/harness.test.js` が壊す場所の有無を調べる。印を `Cpp-HAR-031` に
- 上のすべてをコミットし（`aedbebc`）、利用者の依頼で push した。push の CI は通った（run 46773074754）。利用者の依頼で公開した（手動の実行、run 46774001758。build・deploy とも成功。公開版の bundle に新しい評価器と説明の文があることを確かめた）

#### 次にやること

1. 台帳 XR-018 は `done`（agentic-coding-notes の `8c017a4`。利用者の依頼で push した）。JavaVisualizer に関係する「まだ」は XR-001・XR-009（学期後）と XR-019（記録の時間。直す先は共通コア）
2. 引継ぎのコミットの前に、CppVisualizer に増えた Cpp-HAR-032（共有のリポジトリで出ていくコミットを確かめずに push）を文書のテストが知らせたので写した（[harness/HAR-013](harness/HAR-013-shared-repo-push.md)。`command-guard.py`・テスト・わざと壊す確認 48 通り・CLAUDE.md の 1 文）。このセッションでも agentic-coding-notes を同じ形で push していた（出たのは自分のコミットだけ）。
   - そのとき coverage:check が、JS のスタックがあふれたときの行（`java-debugger.js`）を「通っていない」と出した。確かめると、組み込みのメソッドから呼び戻す `toString` の入れ子が 600 段ほどで JS のスタックを使い切り、説明が「1,200 段まで」と食い違っていた。説明を分け、テスト（JS のスタックを小さくした Node）と ADR-013 の追記を足した
   - ゲート：`npm test` 526 件、coverage:check、test:dom（30 本・2,130 件が同じ）、わざと壊す確認（mutation、48 通り）を通した。これらと引継ぎを一緒にコミットして push した（`34a5d87`。利用者の依頼「引継ぎをコミットして push」。CI は通った、run 46792512497）。利用者の依頼で公開した（run 46793224433。build・deploy とも成功。公開版の bundle に新しい説明の文があることを確かめた）
3. 公開版で、止まらない再帰はエラーまで数秒かかる（ブラウザで約 6.6 秒）。授業で気になる声が出たら、上限を下げるか XR-019 を進める
4. 引継ぎの最後の書き換え（公開の結果）は、利用者の依頼でコミットして push した（文書だけなので CI は走らない）。push していないコミットはない

## 2026-12-01。台帳 XR-016 の JavaVisualizer の側：共通コアの参照を上げ、公開した）

#### 今の状態

- 台帳 XR-016（共通コアの `Recorder` が変わっていない変数の写しを前のイベントと共有する。JSInterpreter の ADR-018、タグ `multilang-core-2026.12.01`。タグは push 済み）の Java の側を済ませ、コミット `4fd6e48` を利用者の依頼で push した。push の CI は通った（run 46633884823。deploy は手動の実行でないので飛ばした）
- `deploy.yml` の `INTERP_CORE_REF` を `multilang-core-2026.12.01` に上げ、CLAUDE.md の「いまの最新は」も合わせた。手元の `../JSInterpreter-core` はすでにそのコミット（`b39951c`）
- `scripts/capture-dom.mjs` に `--base-core <タグ>`（比べる相手だけ共通コアの古いタグでビルド）と `--dump <dir>`（違いのあった場面の HTML 全体を書き出す）を足した
- 古いコア `multilang-core-2026.11.25.2` との画面の比較：30 本のうち 8 本・58 場面で違い。HTML 全体で比べ、すべて「変わった」の強調の印が消えたもの（消えた 3,979・増えた 0・ほかの違い 0）。`long` が BigInt で、`long[]` や循環を含むオブジェクトは `JSON.stringify` が失敗し、毎回「変わった」になっていた。記録は [ADR-012](adr/ADR-012-shared-snapshots.md)（例のテストは `tests/adr-examples.test.js`。共有なしで失敗することを確かめた）。写し 6 つの印を ADR-012 に上げ、開発計画に 1 行
- ゲート：`npm test` 516 件、`coverage:check`、わざと壊す確認（mutation、47 通り）を通した。`test:dom` の印は対象（src・samples・build）を変えていないので要らない。`npm test` の 1 回目に 1 件だけ失敗したが内容が取れず、その後 3 回は通った（ほかのセッションが台帳・CppVisualizer を書き換えている最中に、それを読む文書のテストが当たった可能性）
- 利用者の依頼で公開した（ワークフローの手動の実行、run 46634645499。`4fd6e48`。build・deploy とも成功）。公開版の `app.bundle.js` が写しの共有（`shareSnapshots`）を含むことを確かめた。Java 版の誤った「変わった」の強調は公開版でも消えた

#### 次にやること

1. 台帳 XR-016 に Java の側が済みと書き、Python・C/C++・Go も済んでいたので `done` にして一覧を作り直した（agentic-coding-notes のコミット `2d34d6c`）。利用者の依頼で push した。**台帳 XR-016 は `done`**
2. 利用者の依頼で、引継ぎをコミットして push した（`4cdd0ee`。文書だけなので CI は走らなかった）。**push していないコミットはない**。この行の書き換えだけ作業ツリーに置いている（文書だけ。次の作業と一緒にコミットする）
3. 公開は済み（上）。次に公開するときも、その回ごとに利用者の確認を取る
4. 台帳：JavaVisualizer に関係する「まだ」は XR-001・XR-009（どちらも学期後）だけ

## 2026-12-01。台帳 XR-013・XR-014 の JavaVisualizer の側を直し、Cpp-HAR-028〜030 を写した）

#### 今の状態

- 台帳 XR-013（共有の agentic-coding-notes・作業ブランチの worktree で `git add -A`・`git commit -a` をすると、ほかのセッションの未コミットの変更まで入れる）の JavaVisualizer の側を直した：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo`（Cpp-HAR-029）を写し、テストの例（止める 10・通す 7）も写した。直す前の hook でテストが失敗することを確かめた。記録は [harness/HAR-009](harness/HAR-009-shared-repo-add-all.md)。CLAUDE.md「他のリポジトリの参照と更新」に 1 行
- 利用者の依頼で Cpp-HAR-028 を写した（HAR-010）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`。文書だけの push では CI が走らない）、`concurrency` の `group` に `github.event_name`（push の CI が公開の手動の実行を取り消さない）。CLAUDE.md「確認を取ること」に進め方。テスト 2 つ（直す前の `deploy.yml` で失敗を確かめた）。`deploy.yml` を変えた push の CI は通った。文書だけの push（`28a8b45`）で CI が走らないことも確かめた
- ゲート：`coverage:check`・わざと壊す確認（mutation、47 通り）を通した。`test:dom` は対象のファイルを変えていないので流していない
- 利用者の依頼で push した：JavaVisualizer の `7642e9b`（XR-013）・`9917374`（HAR-010）。push の CI は通った（run 46573510802。deploy は手動の実行でないので飛ばした）。agentic-coding-notes も push した。こちらの台帳のコミット `021d64e` は、ほかのセッションが先に push していた。今回の push で出たのは、ほかのセッションのコミット 2 つ（`fda9056` GoVisualizer の地図、`8c041e5` XR-013 を済みに）。PyVisualizer の側も済み、**台帳 XR-013 は `done`**
- 利用者の依頼で台帳 XR-014（Cpp-HAR-030）の JavaVisualizer の側を直した（HAR-011）：`tests/docs.test.js` が台帳と CppVisualizer を `git rev-parse --git-common-dir` の隣で探す（わざと壊す確認の一時的な作業ツリーから見えず、3 つのテストが飛ばされていた）。わざと壊す確認（mutation）に 2 通り。直す前は 2 通りとも見逃し、直した後は見つけた（47 通り）。印は `Cpp-HAR-030`。写したときは CppVisualizer の HAR-030 は作業中だったが、その後コミットされた（`854349e`）
- 利用者の依頼で push した：JavaVisualizer の `82fbd36`（XR-014。CI は通った、run 46575021765）、agentic-coding-notes の `bc6a3af`（Py）・`5619281`（Java）・`4ca455d`（CppVisualizer のセッションのコミット。Cpp・Go の側を済みと書いたもの）。CppVisualizer も HAR-030 をコミットした（`854349e`）。**台帳 XR-014 は `done`**（CppVisualizer のセッションが閉じて push した。`220d362`）
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる（この引継ぎの書き換えは、HAR-010 の進め方どおり、文書だけなのですぐには push しない）。push・公開は利用者に確認を取ってから
2. 利用者の依頼で、引継ぎだけのコミット（`7108b85`・`28a8b45`）を push した。CI は始まらなかった（HAR-010 のとおり）。そのあとの HAR-010 の記録も push した（`0dcb008`）。**push していないコミットはない**。この行の書き換えだけ、コミットせずに作業ツリーに置いている（文書だけ。次の作業と一緒にコミットする）
3. 台帳：JavaVisualizer が直す先の「まだ」はない（XR-013・XR-014 は済み。XR-001・XR-009 は学期後）
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる。ADR を足したら [sources-of-truth.md](sources-of-truth.md) の 2 節の写しの印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

## 2026-12-01。台帳 XR-012 を直し、Cpp-HAR-025〜027 を読んで写した。setup-java を v5 に）

#### 今の状態

- 台帳 XR-012（守る hook が、兄弟のタグの一覧と heredoc の中身を書き換えと読んで止める）を直した：`protect-production.py` を CppVisualizer の直したもの（Cpp-HAR-026）に写し、テストの例も写した。直す前の hook でテストが 2 件失敗することを確かめた。記録は [harness/HAR-008](harness/HAR-008-copy-cpp-har-025-027.md)
- Cpp-HAR-025（読み込み待ち。元はこちらの HAR-002）：待ち続けずに 15 秒で止める `scripts/lib/page-ready.mjs` を写し、`dom-capture.mjs`・`java-page.mjs` で使う。Cpp-HAR-027 はこちらの HAR-007 の写しで、変えるものはない
- Cpp-HAR-024（`test:dom` のキャッシュ）は、コミットされたものを読み、今は写さないことにした（Java の `test:dom` は約 4 分で効き目が小さい。[harness/README.md](harness/README.md) の「写していない」の表）。印は `Cpp-HAR-027`
- わざと壊す確認（mutation）に 2 通り足して 42 通り。ゲート：`coverage:check`・わざと壊す確認（mutation）を通した。`test:dom` は対象のファイルを変えていないので流していない
- JavaVisualizer は利用者の依頼でコミットし（`9d2553c`）、push した。**push していないものはない**。台帳 XR-012 を `status: done` にして、agentic-coding-notes でコミットした（`6d3b658`。その後 push 済み）。利用者の依頼で、agentic-coding-notes の 07 章に残っていた「Java は XR-012 と Cpp-HAR-025〜027 が残っている」と「3つの今の姿」の表を今に合わせてコミットした（`128f455`。利用者の依頼で push した）。JavaVisualizer では、この引継ぎの書き換えをコミットして push した
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま
- CI に「setup-java v4 は古い（Node.js 20）」の注意が出たので、利用者の依頼で `.github/workflows/deploy.yml` を `actions/setup-java@v5` に上げた（`821ee06`。v6 も出ている）。push の CI は通り（run 46548783227）、注意は消えた

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから。agentic-coding-notes の 07 章のコミット（`128f455`）は push 済み。この引継ぎを直した push の CI も `gh run list` で確かめる
2. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：JavaVisualizer が直す先の「まだ」はない（XR-001・XR-009 は学期後）
3. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）
4. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

## 2026-11-30（ハーネス・コンテキストの層を CppVisualizer から写した）

#### 今の状態

- [harness-plan.md](harness-plan.md) の段階 A〜D と 3.5 節を行い、利用者の確認を取って push した（すべて push 済み。CI は通った）。利用者の依頼でワークフローを手動で実行して公開した（run 46414998967。公開したサイトで 01・31・33 のサンプルを最後まで実行し、ブラウザのエラー 0 件）。結果は計画書の 6 節、記録は [harness/README.md](harness/README.md)（HAR-001〜007）
- ゲート：全テスト 510 件・`coverage:check`・`test:dom`（30 本・2130 件が同じ）・わざと壊す確認（mutation、40 通り）を通し、印がそろっている
- 画面のタグを `multilang-2026.11.30.2` に上げた（CI と CLAUDE.md）。`capture-dom.mjs --base-visualizer multilang-2026.11.26.2` で Java の表示が変わらないことを確かめた
- `4ac7a91` の push で CI が失敗した（Chromium がない・ubuntu-26.04・`tests/.cache/` を探した。HAR-006）。3 回直して、`12af2b5` で CI が通った
- 本物の Java の結果を `tests/.cache/` に残すようにした（HAR-004）。全テストは 2 回目から十数秒
- 利用者の依頼で、セッションの始まりに引継ぎの「0. 最新」を表示する SessionStart の hook `handoff-show.py` を足した（HAR-007）。書く側（Stop の hook）と合わせて、頼まなくても続きができる
- agentic-coding-notes：07 章に 2.2 節（JavaVisualizer の再点検）、台帳に XR-011。XR-010 の直す先から JavaVisualizer を外した。どれも push 済み

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから（2026-11-30 の次のセッションで確認：push していないものはない）
2. 済み（2026-11-30）：SessionStart の hook `handoff-show.py`（HAR-007）が、本物のセッションの始まりで「0. 最新」と台帳を表示した
2a. **次の作業の候補（1 番目）**：CppVisualizer が Cpp-HAR-024（`test:dom` の比べる相手のキャッシュ）を `ed5f466` でコミットした。読んで写すかを決める
3. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：XR-010（ポートの衝突）の Java の側は済み（直す先は PyVisualizer だけにした）。XR-011（取り込みの読み込み待ち）は CppVisualizer で直す
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）。CppVisualizer に HAR-007（引継ぎを始まりに表示する）を入れるかは、向こうのセッションで決める。Cpp-HAR-024（`test:dom` のキャッシュ）は読んだが、向こうがコミット前だったので写していない（[harness/README.md](harness/README.md) の「写していない」の表）
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

