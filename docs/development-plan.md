# JavaVisualizer 開発計画（初版 2026-11-25、Phase 0〜4 の結果を反映 2026-11-26）

<!-- 反映済み: ADR-039 -->

出発点は [PyVisualizer の docs/multilang-plan.md](../../PyVisualizer/docs/multilang-plan.md)（4.2 節）。PyVisualizer の [開発計画書](../../PyVisualizer/docs/development-plan.md) と同じ構成・同じ進め方にする。

## 1. 目的

入門の Java（大学の最初のプログラミングの授業で扱う範囲）の実行過程を、JSVisualizer・PyVisualizer と同じ画面・同じ 12 種類のビューで可視化する。式・文・関数呼び出しの単位で前後に移動しながら、変数・コールスタック・配列・オブジェクト・呼び出しツリーなどを確かめられるようにする。

Java で特に見せたいもの（JS・Python にない学びどころ）：

- **型**：変数に型があること、`int` のあふれ（`Integer.MAX_VALUE + 1`）、整数の割り算（`7 / 2` は `3`）、暗黙の型の変換と明示的なキャスト
- **参照**：配列・オブジェクト・`String` は参照であること、`==` と `equals` の違い、`null` と `NullPointerException`
- **クラス**：フィールド・コンストラクタ・メソッド・`static` とインスタンスの違い・継承

## 2. 前提と制約

- 学期中（〜2027 年 1 月）は、授業で使っている JSInterpreter・JSVisualizer の main に触らない。画面・共通コアへの追加は作業ブランチ（`feature/multilang`・`feature/interp-core`）に入れ、タグを付けて参照する（[CLAUDE.md](../CLAUDE.md)）
- 学期中に Java を進め、続けて CppVisualizer（C、続いて C++）を進める（multilang-plan.md 5 節）。そのため、画面に足すものは、C/C++ でも使える形を意識する（例：型付きの変数の表示は C でも使う）
- 公開（GitHub Pages）は、PyVisualizer と同じく、仕上げてから決める

## 3. アーキテクチャ

```
Java のソース
  → @lezer/java の構文木
  → 自前の変換（src/engine/parse.js）で ESTree 名の AST（Java 固有の構文は新しい型）
  → Java の評価器（src/engine/interpreter.js）が共通コアの Recorder でトレースを記録
  → JSVisualizer の画面（言語プロファイル src/lang/java.js で Java の値の見せ方を渡す）
```

PyVisualizer と同じく、エンジン・言語プロファイル・サンプル・マニュアル・サイトをこのリポジトリに置き、共通コア（`js-interpreter/core`）と画面（`js-visualizer`）を参照する。

### 3.1 値の表現（Phase 0 で決め、ADR にする）

| Java | 候補 | 決めること |
|---|---|---|
| `int`・`short`・`byte` | JS の number（演算のたびに 32 ビットなどに切り詰める。`Math.imul`・`\| 0`） | 整数の割り算・剰余（0 への切り捨て）、`ArithmeticException: / by zero` |
| `long` | BigInt（64 ビットに切り詰める） | `L` の付いたリテラル、`int` との混在 |
| `double`・`float` | 印付きの数（Python の `PyFloat` と同じ考え方） | **表示は Java の規則**（`Double.toString`：`1.0E10`・`1.0E-5`・`0.30000000000000004`）。本物の Java と大量に比べるテストを作る |
| `char` | 印付きの値（表示は `'a'`、演算では整数） | `char + 1` は `int`、`(char)` のキャスト |
| `boolean` | JS の boolean | |
| `String` | **同一性を持つオブジェクトにするか**（`==` と `equals` の違いを見せるため） | リテラルの共有（intern）、`+` で新しいオブジェクトができること。メモリのビューでどう見せるか |
| 配列 | JS の配列＋要素の型・長さの印 | 既定値（`0`・`false`・`null`）、`ArrayIndexOutOfBoundsException`、2 次元配列 |
| クラスのインスタンス | Python の `PyInstance` と同じ作り（クラスと属性） | フィールドの既定値、`static` フィールドの置き場所と見せ方 |
| `null` | JS の null | 表示 `null`、`NullPointerException` |
| `ArrayList`・`HashMap`（Phase 5） | リスト・辞書の印付き | **`HashMap`・`HashSet` の繰り返しの順序**を本物と同じにするには、`hashCode` とバケットの並びを再現する必要がある |

### 3.2 静的な検査（コンパイルエラー）

Java は実行の前にコンパイルし、型の誤りなどを見つける。入門では、コンパイルエラーの理解も大事。どこまで検査するかを Phase 0 で決める（ADR）。

- 最低限：構文エラー、宣言していない変数、型の合わない代入（`int x = 3.5;`）、`return` の忘れ、`String` を `int` に代入
- 見送るもの：ジェネリクスの型検査、オーバーロードの細かな解決、到達できない文の検査など（必要になったら足す）
- 本物と比べるとき：本物の Java もコンパイルエラーになるプログラムでは、エラーになることだけを比べる（メッセージは英語表示のときに `javac` と同じ文面を目指す）

## 4. フェーズ計画

| Phase | 内容 | 完了条件 | 状況 |
|---|---|---|---|
| **0. スパイク** | `@lezer/java` の評価（入門の構文が読めるか、`record`・`switch` 式・`var`・テキストブロックなど）、AST の変換と小さな評価器、共通コア・画面に載せて全ビューを確認。値の表現と静的な検査の範囲を決める。本物の Java から変数の状態を取り出す方法（JDI）を試す | 報告書 `docs/phase0-report.md`。共通の契約（TraceEvent・ESTree 名の AST・言語プロファイル）で進めてよいかの判断（Go / No-Go）。値の表現の ADR | **済み**（2026-11-25） |
| **1. 土台の調整** | 画面・共通コアに Java のために要るもの（3.1 節・6 節）を作業ブランチに足す。JS 版・Python 版が変わらないことを確かめ、タグを付ける | JS 版の画面が変更前と一致（`capture-js-dom.mjs`）、PyVisualizer のテストが通る | **済み**（2026-11-26） |
| **2. エンジンの MVP** | 5 節の範囲。本物の Java との比較テスト（出力・例外・変数の状態の変化） | 比較テストがすべて通る | **済み**（2026-11-26） |
| **3. 言語プロファイル** | 値の見せ方（`valueModel`）・色分け・実行トレースの行・エラーメッセージの英語化 | Java の値が Java の書き方で表示される。ADR の例のテスト | **済み**（2026-11-26） |
| **4. アプリ** | サンプル（JS 版の 21 本に対応）、マニュアル（日本語・英語）、デプロイの準備、README | 全サンプル × 全タブでブラウザのエラー 0 件 | **済み**（2026-11-26）。2026-11-26 に公開（https://tntetsu.github.io/JavaVisualizer/） |
| **5. 対象の拡大** | `ArrayList`・`HashMap`・インターフェース・`switch` の新しい形など、授業で使う範囲まで | 比較テストがすべて通る | **済み**（2026-11-26）。同じ日に公開した。2026-12-12 にキュー・スタック（[ADR-019](adr/ADR-019-queues-and-stacks.md)、台帳 XR-049）と、`record`・可変長引数・try-with-resources・`switch` の型パターン（[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)、台帳 XR-052）、`Iterable`・`Iterator` の実装（[ADR-021](adr/ADR-021-user-iterables.md)、台帳 XR-048）、`java.util.Random`（[ADR-022](adr/ADR-022-java-util-random.md)、台帳 XR-051）を足した |
| **6. インタープリター単体の配布** | エンジンを画面とは別のライブラリ `java-interpreter.js`・CLI として配る（[library-plan.md](library-plan.md)、PyVisualizer の ADR-019 の写し） | ライブラリのテストが配布物とソースの両方で通る。`java-interpreter-v0.1.0` の Release | 方針を決めた（2026-12-11、[ADR-017](adr/ADR-017-interpreter-library.md)）。同じ日に実装した（0.1.0。使い方は [library.md](library.md)）。Release `java-interpreter-v0.1.0` を作り、公開した（run 48768732522）。準備で見つけたエンジンの抜けは [ADR-018](adr/ADR-018-engine-gaps.md) で直した。0.1.1（2026-12-11）・0.1.2（2026-12-12）の Release を出した。0.1.3（ADR-022・024〜026・`flatMap`・`new Scanner("…")`・スレッドの段階 1・2。スレッドの誤りの `status` は [ADR-023](adr/ADR-023-threads.md) の追記（ライブラリ））の Release を 2026-12-13 に出した。0.1.4（ラベルつきの break／continue。[ADR-027](adr/ADR-027-labeled-break-continue.md)）も同じ日に出した。0.1.5（`main` の例外の後も、ほかのスレッドを最後まで動かす。本物と同じ。ADR-023 の追記（ライブラリ）の例 6）も同じ日に用意した |

### 4.1 各フェーズの結果

**Phase 0（2026-11-25、[phase0-report.md](phase0-report.md)）**：Go。共通コアと画面を変えずに動き、本物の Java との比較がすべて一致した。値の表現は [ADR-002](adr/ADR-002-java-value-representation.md)、AST とトレースは [ADR-003](adr/ADR-003-ast-and-trace.md)、静的な検査は [ADR-004](adr/ADR-004-static-checks.md)。スパイクで MVP（5 節）の大半（`Scanner` を除く）ができたので、Phase 2 はその残りと比較テストの追加になる。共通コアのイベントの値が複製されない不具合を見つけて直し、JS 版・Python 版の公開版にも反映した（JSInterpreter の ADR-017）。

**Phase 1（2026-11-26、[phase1-report.md](phase1-report.md)）**：制御フロー・置換・式評価のビューが Java で動くようにした。変数の型の表示、`String` をメモリのヒープに置く見せ方、`static` フィールドの見出しを、言語プロファイルの省略できる項目として足した（JSVisualizer の ADR-055 追記、ADR-002・ADR-003 追記）。JS 版の画面は 3,050 件すべて変更前と一致し、JSVisualizer の作業ブランチにタグ `multilang-2026.11.26` を付けた。

**Phase 2（2026-11-26、[phase2-report.md](phase2-report.md)）**：比較テストがすべて通る（出力と例外 44 本、コンパイルエラー 44 種、変数の状態 37 本）。`Scanner` で入力欄から読む（[ADR-005](adr/ADR-005-scanner-input.md)）。オーバーロードを宣言の型で選ぶ、条件演算子の結果の型など、比較で見つけた食い違いを直した。値を入れる前に使う変数・到達できない文・検査例外・`final` への再代入を、実行前に `javac` と同じ文面で見つける（ADR-004 追記）。

**Phase 3（2026-11-26、[phase3-report.md](phase3-report.md)）**：値の書き方とエラーメッセージを決めた（[ADR-006](adr/ADR-006-display-and-messages.md)）。英語表示は `javac`・JVM と同じ文面、見出しに「Compile Error」、`NullPointerException` は何が `null` だったかを書く（本物と 27 通りで一致）、入力欄は Scanner の文言、色分けの修正。JS 版の画面は 3,050 件一致し、JSVisualizer の作業ブランチにタグ `multilang-2026.11.26.2` を付けた。

**Phase 4（2026-11-26、[phase4-report.md](phase4-report.md)）**：サンプル 24 本（JS 版の 21 本に対応＋Java 向け 3 本）、マニュアル（日本語・英語）、README（日本語・英語）、GitHub Actions のワークフロー（push ではテストとビルドだけ、公開は手動）。全サンプル × 全タブでブラウザのエラー 0 件。

**Phase 5（2026-11-26、[phase5-report.md](phase5-report.md)）**：比較テストがすべて通る（テスト 413 件、サンプル 30 本）。2026-11-26 に公開した。
- 済み：`ArrayList`・`List.of`・`Collections`・`StringBuilder`・ラッパー型とジェネリクスの型（[ADR-007](adr/ADR-007-collections-and-wrappers.md)）、抽象クラス・インターフェース・`Comparable`・`enum`・`switch` 式・`instanceof` のパターン・入れ子の型（[ADR-008](adr/ADR-008-interfaces-enums-switch.md)）、`HashMap`・`HashSet`・`TreeMap`・`LinkedHashMap`・`TreeSet`・`LinkedHashSet`・`Map.of`・`Set.of`・`Map.Entry`（繰り返しの順序を本物と同じにする。`Integer` の `null` を取り出したときの `NullPointerException` の文面、`ConcurrentModificationException`。[ADR-009](adr/ADR-009-maps-and-sets.md)）、サンプル `28_hash_map`
- 済み：サンプル（`29_interfaces`・`31_enum_switch`）、マニュアル・README の「使える Java の範囲」の更新、報告書
- 済み：ラムダ式・メソッド参照・関数型インターフェース（`forEach`・`sort`・`merge`・`Comparator` など。[ADR-010](adr/ADR-010-lambdas.md)）、サンプル `32_lambdas`
- 済み：ストリーム（遅延評価を本物と同じ順序で）・`Optional`・`Collectors`（[ADR-011](adr/ADR-011-streams.md)）、サンプル `33_streams`
- 公開：2026-11-26 にワークフローを手動で実行して公開した

**Phase 5 のあと（2026-12-01）**：共通コアのタグを `multilang-core-2026.12.01` に上げ、変わっていない変数の写しを前のイベントと共有する（再帰が深いときのメモリ。台帳 XR-016）。`long[]` や循環を含むオブジェクトが、変わっていないのに毎回「変わった」と強調されていたのが消える（[ADR-012](adr/ADR-012-shared-snapshots.md)）。公開は次の手動の実行から

**同じ日（台帳 XR-018）**：評価器をジェネレーターと駆動役（トランポリン）で動かし、正しい再帰が `sum(200)` で止まっていたのを `sum(1000)` まで動くようにした。呼び出しの深さの上限は 1,200 段（共通コアの記録の時間で決めた）。超えたときは「このツールの上限。本物の Java はもっと深く動く」と説明する（[ADR-013](adr/ADR-013-evaluator-trampoline.md)）

**2026-12-02（台帳 XR-019）**：記録が書き込みを数え、書き込みのない外側のフレームは写さない（GoVisualizer の写し）。ブラウザで `sum(1000)` 10 秒 → 0.3 秒、止まらない再帰 6.6 秒 → 0.25 秒（[ADR-014](adr/ADR-014-write-tracking.md)）

**2026-12-05（台帳 XR-024）**：自作の総称クラス・総称メソッドを動かした。GoVisualizer の ADR-007 の案 A と同じ見せ方で、コールスタックに決まった型引数つきの名前（`<Integer>max`）、変数は実際の型（`Integer a`）、値は `Box<String>{…}`。実行の意味は本物と同じく型消去。サンプル `34_generics`（[ADR-015](adr/ADR-015-generics.md)）

**同じ日（台帳 XR-030）**：駆動役と書き込みの追跡を、このリポジトリの写しから共通コアのもの（JSInterpreter の ADR-019）に置き換えた（全 74 本のトレースが前と同じ）。呼び出しの深さの上限を 1,200 段から 2,000 段にした（田中さんの判断。3,000 段だと止まらない再帰の約半分が先に画面の最大ステップ数に当たる）。CI の参照を共通コア `multilang-core-2026.12.04`・画面 `multilang-2026.12.05` に上げた（[ADR-016](adr/ADR-016-common-core-depth.md)）

**2026-12-11**：インタープリター単体の配布（java-interpreter）の方針を決めた。言語に依存しない決めごとは PyVisualizer の ADR-019 と同じにし、Java で決めたのは 6 つ（コンパイルエラーは `syntax-error` の `CompileError`、`long` の JSON の形、`String` の `id`・`ref`、`repr` の第 2 引数に実行を渡す、変数の宣言の型 `types` など。[ADR-017](adr/ADR-017-interpreter-library.md)）

**2026-12-11**：ライブラリの準備で見つけたエンジンの抜け（入れ子の例外の名前 `Main$E`・入れ子のクラスから外の static を名前だけで使う形・`Arrays.sort` の範囲の形・`iterator()`）を直した。直す途中で見つけた 4 つ（`addAll(位置, …)`・`Arrays.fill` の引数の数・`to` などのモジュールの語の名前・代入先のない `<>` の推論）も直した（[ADR-018](adr/ADR-018-engine-gaps.md)）

**2026-12-12（台帳 XR-049）**：`ArrayDeque`・`LinkedList`・`Stack`・`PriorityQueue` と `Queue`・`Deque` の型を足した。並びは本物の `println` と同じ（`PriorityQueue` はヒープの配列の順）で、画面は変えていない。繰り返しの途中で変えたときの `ConcurrentModificationException` も、種類ごとの本物のイテレーターに合わせた。サンプル `35_queue_bfs`（[ADR-019](adr/ADR-019-queues-and-stacks.md)）

**2026-12-12（台帳 XR-052）**：`record`（`static final` の入れ子のクラスに変える。`toString`・`equals`・`hashCode` は本物と同じ）・可変長引数（配列）・try-with-resources（逆の順に `close()`、抑えた例外も本物と同じ）・`switch` の型パターン（`case Integer i when …`・`case null`。網羅と支配のコンパイルエラーも）を足した。`@lezer/java` が型パターンを読めないので、読む前に同じ長さの名前に置き換える。レコードのパターン・`sealed` はまだ（[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)）

**2026-12-12（台帳 XR-048）**：自作のクラスに `Iterable`・`Iterator` を実装して、拡張 `for`・`forEach` で回せるようにした。本物と同じく `iterator()`・`hasNext()`・`next()` を自作のメソッドとして呼び（`IteratorCall` のイベント）、ステップ実行で中に入る。匿名クラス・内部クラスはまだ（[ADR-021](adr/ADR-021-user-iterables.md)）

**2026-12-12（台帳 XR-051）**：`java.util.Random` を足した。本物と同じ 48 ビットの線形合同法と取り出し方で、種を決めれば `nextInt`・`nextInt(上限)`・`nextInt(下限, 上限)`・`nextLong`・`nextDouble`・`nextBoolean`・`nextGaussian` の列と `Collections.shuffle(list, rnd)` の並びが本物と同じ（多くの種・上限で本物と比べるテスト `tests/random.test.js`）。種を決めない `new Random()` は実行ごとに変わる。`Math.random()` は今のまま種 42。ストリーム（`ints()`）・`nextFloat`・`SecureRandom` などはまだ（[ADR-022](adr/ADR-022-java-util-random.md)）

**2026-12-12（台帳 XR-053）**：スレッドの扱う範囲と見せ方を決めた（実装はまだ）。評価器がすでにジェネレーターなので、どこでも止まって続けられる。切り替えは止まる所だけ（決まった順）、データ競合は「競合の候補」の印、見出しは本物の名前（`main`・`Thread-0`）、止まっているスレッドの変数も描く。段階 1 は `Thread`・`join`・`sleep`・`synchronized`・`AtomicInteger`、段階 2 は `ExecutorService`・`CountDownLatch`・`wait`／`notify` など（[ADR-023](adr/ADR-023-threads.md)）

**2026-12-12（台帳 XR-053）**：スレッドの段階 1 を実装した（★5〜★7 は案 a）。スレッドごとに駆動役を持ち、止まる所（`join`・`sleep`・取れない鍵・終わり）で切り替える（`src/engine/threads.js`）。記録は共通コアの `FlowRecorder`、競合の候補は GoVisualizer の `race.js` の写し。`synchronized`（メソッド・文）・`AtomicInteger`・スレッドの中の例外・デッドロックの説明。組み込みのメソッドが呼ぶラムダ式の中では止まれない（エラーにする）。本物との比べ方は、出力（`_anyorder` は並べ替え、ほかのスレッドの例外の 1 行も）と、スレッドごとの変数の状態の変化（JDI）。サンプル `36_threads`。画面の言葉の差し替え（`messages`）は作業ブランチに頼む（[ADR-023](adr/ADR-023-threads.md) 追記）

**2026-12-12（台帳 XR-053）**：スレッドの段階 2 を実装した（★8〜★10 は案 a）。`ExecutorService`（`newFixedThreadPool`・`newSingleThreadExecutor`・`submit`・`execute`・`shutdown`・`awaitTermination`・`close`）と `Future`、`wait`／`notify`／`notifyAll`、`CountDownLatch`、`ReentrantLock`、`ConcurrentHashMap`（繰り返しの順は本物の表の写し。`tests/chm.test.js`）。`shutdown()` を忘れたプールはエラーで止める（★8）。`notifyAll()` で起きたスレッドは待ち始めた順（★9）。コレクションのメソッドの呼び出しも競合の候補に数える。あわせて、ラムダ式の本体の検査例外を外側の `throws` で許していた誤りと、比べる道具が最初の `start()` の前を流れ 0 と数えていた誤りを直した。サンプル `37_producer_consumer`・`38_thread_pool`（[ADR-023](adr/ADR-023-threads.md) 段階 2 の追記）

**2026-12-12**：`Arrays.asList`（本物と同じく配列のビュー。メモリのビューでは、リストの箱から配列の箱へ矢印 1 本）と `Arrays.deepToString` を足した（[ADR-024](adr/ADR-024-arrays-aslist-deeptostring.md)）

**2026-12-12**：`new Scanner("10 20 30")` は、入力欄でなく、その文字列を Scanner ごとの位置で読むようにした（前は引数を見ずに入力欄を読んでいた）。`new Scanner()`・`new Scanner(5)` はコンパイルエラー（[ADR-005](adr/ADR-005-scanner-input.md) の追記）

**2026-12-12**：ストリームの `flatMap` を足した（本物と同じく要素ごとに進む）。あわせて `List.of(List.of(1, 2), List.of())` の型と `List::stream` のメソッド参照を直した（[ADR-011](adr/ADR-011-streams.md) の追記）

**2026-12-12**：総称のインターフェース（`interface Box<T>`・`interface Transformer<A, B>`）と、総称クラスの継承（`class Square extends Shape<Integer>`）を足した。親の型引数で親のメソッドの型を置き換えて、呼び出し・実装・推論を調べる。あわせて、自作のインターフェースのラムダ式の値で `default` メソッドを呼ぶと本体を呼んでいた誤りを直した（[ADR-025](adr/ADR-025-generic-interfaces.md)）

**2026-12-12**：ワイルドカードの型引数（`List<? extends Number>`・`List<?>`・`List<? super Integer>`）と `Number` 型を足した。本物と同じく、読んだ所でワイルドカードを名前のない型（`CAP#1`）に置き換えて調べるので、`? extends` に足せない・`? super` から読んだ値は `Object` などの誤りが javac と同じ文面になる。`List<Number> xs = new ArrayList<Integer>()` の誤りも本物と同じ文面にし、`addAll` の引数の型も調べるようにした（[ADR-026](adr/ADR-026-wildcards.md)）

**2026-12-12**：変数の状態の比較（JDI）で、1 行に書いた例外で終わるメソッドが本物と合わなかったのは、こちらの比べる道具が、例外で抜けるフレームでも抜ける時点の状態を記録していたためだった。直して、捕まえられない例外で終わるプログラム（`uncaught_*`）も、例外が起きるまでを比べるようにした（画面とエンジンは変えていない。[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md) の追記）

**2026-12-13**：ラベルつきの `break`・`continue`（`break outer;`・`continue outer;`）を足した。新しいノード型は作らず、ラベルの付いた文に列挙されない `labels` を持たせるので、トレースの形と画面は変わらない。javac と同じ 3 つの誤り（`undefined label`・`not a loop label`・`label … already in use`）も出す（[ADR-027](adr/ADR-027-labeled-break-continue.md)）。比較表で Java に残っていた ✗ はこれで最後

**2026-12-13**：`main` が捕まえられなかった例外で終わっても、本物と同じく、ほかのスレッドが終わるまで動かしてから `main` の例外で終えるようにした（画面とライブラリ 0.1.5。0.1.3 で本物と違うまま残し、田中さんに尋ねていたもの。[ADR-023](adr/ADR-023-threads.md) の追記（ライブラリ）の例 6）

**2026-12-28**：あふれたら例外にする計算 `Math.addExact`・`subtractExact`・`multiplyExact`・`incrementExact`・`decrementExact`・`negateExact`・`toIntExact`・`absExact`（`int`・`long` の版）を足した（台帳 XR-065）。`ArithmeticException` の日本語の説明は「整数を 0 で割りました」に決まっていたので、メッセージに合わせて、0 での割り算とあふれを書き分け、プログラムが自分で作った例外には付けないようにした。`Math::max`・`Math::addExact` などのメソッド参照が「型 Math が見つかりません」で止まっていたのも直した

**2026-12-28**：`Math` のすべてのメソッドで、引数の数と型を本物と同じように検査するようにした（`Math.sqrt("a")`・`Math.floorMod(1.5, 2)`・`Math.max(1)` はコンパイルエラー。前は `NaN` などを出して動いていた）。`null` のラッパー型を渡すと `NullPointerException` になる。`Math.floorMod(long, int)` は本物と同じく `int` を返す（前は `long` で、`int x = Math.floorMod(5L, 2);` が誤ってコンパイルエラーになっていた）。引数の形と戻り値の型は `check.js` の表 `MATH_METHODS` にまとめた

## 5. MVP の対象範囲（Phase 2）

- **プログラムの形**：1 つのファイル。`public class Main { public static void main(String[] args) { … } }` と、同じファイルの中のほかのクラス。`import java.util.*;`（`Scanner` など）は読み飛ばす（使えるクラスは用意したものだけ）
- **型**：`int`・`long`・`double`・`boolean`・`char`・`String`、配列（1 次元・2 次元）
- **文**：変数の宣言と代入（`+=`・`++`・`--` を含む）、`if`／`else`、`while`、`do`／`while`、`for`、拡張 `for`、`switch`（従来の形）、`break`／`continue`、`return`
- **式**：算術（整数の割り算・あふれ）、比較、論理（短絡評価）、条件演算子、キャスト、文字列の連結
- **メソッド**：`static` メソッド、引数（値渡し。参照の値渡しも見せる）、再帰、オーバーロード（引数の数と型で選ぶ基本の形）
- **クラス**：フィールド・コンストラクタ・インスタンスメソッド・`this`・`static` フィールド、継承と `super`・オーバーライド
- **例外**：`try`／`catch`／`finally`、`throw`、よく出る実行時例外（`ArithmeticException`・`ArrayIndexOutOfBoundsException`・`NullPointerException`・`NumberFormatException`）
- **標準ライブラリ**：`System.out.println`・`print`・`printf`、`String` の主なメソッド、`Math`、`Integer.parseInt`・`Integer.MAX_VALUE`、`Scanner`（入力欄から読む。PyVisualizer の ADR-007 と同じ）
- **対象外（MVP）**：ジェネリクスの型検査（`ArrayList<Integer>` の型引数は読み飛ばす）、ラムダ式・ストリーム、スレッド、パッケージ、ファイルの読み書き、内部クラス

## 6. 画面（JSVisualizer の作業ブランチ）に要るもの（見込み）

- 型付きの変数の表示（変数のビュー・コールスタック・メモリのビューで `int x = 3` の型が分かる）。C/C++ でも使う
- `null` の表示（`valueModel` の `literal` で足りるか）
- 配列の既定値と固定の長さ、2 次元配列（配列の配列）の見せ方
- `String` を参照として見せるか（メモリのビューで、文字列もヒープに置いて矢印で指す）
- `static` フィールド（クラスの中の変数）の置き場所
- 制御フローのビュー：`do`／`while`（JS にあるので対応済み）、`switch`、拡張 `for`

## 7. 本物の Java との比較

- **出力と例外**：`java Main.java` で実行し、標準出力と、例外で終わったときの例外のクラスとメッセージを比べる（`Exception in thread "main" java.lang.ArithmeticException: / by zero`）
- **変数の状態の変化**：JDI（`com.sun.jdi`）を使う小さな Java のプログラム（`tests/tools/TraceStates.java` などの名前で）で、本物の Java をステップ実行し、行ごとのローカル変数の値の列を JSON で出す（PyVisualizer の `tests/tools/trace_states.py` に当たる）
  - `java Main.java` の実行はローカル変数の名前の情報（`-g`）を付けずにコンパイルするかもしれない。その場合は `javax.tools`（`jdk.compiler` モジュール。この環境にある）で `-g` を付けてコンパイルしてから JDI で起動する
- **コンパイルエラー**：本物の Java もコンパイルエラーになるプログラムは、エラーになることを比べる
- **書式と小数の表示**：`printf`・`String.format`・`Double.toString` を、値 × 書式の大量の組み合わせで本物と比べる（PyVisualizer の `tests/format.test.js`）

## 8. リスク

| リスク | 対策 |
|---|---|
| `@lezer/java` が入門の構文を読めない・木の形が扱いにくい | Phase 0 で評価する。読めない構文は「まだ対応していません」と分かるメッセージにする |
| `String` の同一性（`==`）や `HashMap` の順序を本物と同じにするのが難しい | Phase 0 で値の表現を決める。順序は Phase 5 で `hashCode` を再現する |
| 静的な検査を作り込みすぎる | 3.2 節の最低限から始め、授業で必要なものだけ足す |
| 画面への追加が JS 版・Python 版を変える | 作業ブランチで足し、変更前後の画面の比較と PyVisualizer のテストで確かめる。タグで参照を固定する |
| 実行が遅い（型の切り詰めなどで演算が増える） | 上限（ステップ数）は共通。大きめの入力で計測する |

## 9. 決めること

| # | 論点 | 時期 |
|---|---|---|
| 1 | 値の表現（3.1 節。特に `String` の同一性、`double` の表示） | Phase 0 → **決定**（ADR-002。`String` は同一性を持つ。`double` は `Double.toString` と一致） |
| 2 | 静的な検査の範囲（3.2 節） | Phase 0 → **決定**（ADR-004） |
| 3 | 型付きの変数を画面でどう見せるか（6 節） | Phase 0〜1 |
| 4 | `static` フィールドの置き場所と見せ方 | Phase 0〜1（Phase 0 は仮に、グローバルのスコープに `Main.count` の名前で置いた） |
| 7 | プログラムの最後の時点の見せ方（`main` が終わると変数がすべて消える） | **決定**（2026-11-25）：空のままにする。実行が終わったら、すべて解放されることが見えてよい（ADR-003） |
| 8 | イベントの値（`value`）を共通コアで複製するか（JS 版の式評価・置換の表示も直る） | **決定**（2026-11-25）：誤りなので直す。JS 版も含む（JSInterpreter の ADR-017） |
| 5 | サンプルの範囲（JS 版の 21 本に対応させるか、Java 向けに入れ替えるか） | **決定**（2026-11-26）：JS 版の 21 本に対応させ（クロージャは static とインスタンスに置き換え）、Java 向けの 3 本を足す |
| 6 | 公開の方法（GitHub のリポジトリを公開するか） | **決定**（2026-11-26）：リポジトリを公開し、GitHub Pages で公開する。公開（デプロイ）はワークフローの手動の実行（workflow_dispatch）で行い、main への push ではテストとビルドだけ |

**2026-12-29**：台帳 XR-069 の違い（`split`・`isWhitespace`・`strip` がエラーなしで本物と違う答えになる 3 つと、正しいのにコンパイルエラーになる 5 種類）を直し、匿名クラス（`new Comparator<String>() { … }`）を足した（台帳 XR-075 の Java の分。[ADR-028](adr/ADR-028-anonymous-classes.md)）。匿名クラスは、パーサーが囲むクラスの入れ子のクラスとして置くので、新しいノード型はない。見出しは本物の名前に作るもとの型を添えた `Main$1 (Comparator<String>)`、外側から写した変数は、ラムダ式と同じく、それを使うメソッドのローカル変数として見せる。題材を足す途中で見つけた、`null` の入った `String` の変数の連結が誤ってコンパイルエラーになるのも直した（ライブラリ 0.1.8）

**2026-12-29（2 回目）**：`@Override` の付け間違いと、同じメソッド・コンストラクタ・フィールドの二重の宣言を、本物と同じコンパイルエラーにした。値の `getClass()`（`getName()`・`getSimpleName()`・`==` での比較）を足した。値は画面で `class Main$Dog` の 1 語（[ADR-029](adr/ADR-029-override-and-getclass.md)）。クラスリテラル（`Dog.class`）はまだ扱わない（ライブラリ 0.1.9）

**2026-12-29（3 回目）**：クラスリテラル（`Dog.class`・`int[].class`。`getClass()` と同じ値。`isInstance` と、`synchronized (Main.class)` の鍵も）と、`java.util.Objects`（`hash`・`equals`・`requireNonNull` など）を足した（[ADR-030](adr/ADR-030-class-literals-and-objects.md)。ライブラリ 0.1.10）

**2026-12-29（4 回目）**：ラムダ式・メソッド参照のキャスト（`(Runnable) () -> …`）と、`Iterable`・`AutoCloseable`・`Comparable` にラムダ式を入れる書き方を足した。ラムダ式の値が、入れた先のインターフェースの型を持つようにした（[ADR-031](adr/ADR-031-lambda-value-types.md)。ライブラリ 0.1.11）

**2026-12-29（5 回目）**：総称メソッドの型引数を、代入先の型からも決めるようにした（`Comparator<String> c = rev();`・`List<Number> x = List.of(1, 2.5);`・`nums(List.of(1, 2))`。前は正しいのにコンパイルエラーになるものがあった。[ADR-032](adr/ADR-032-target-typing.md)。ライブラリ 0.1.12）

**2026-12-29（6 回目）**：境界が組み込みの型の型パラメータ（`T extends List<Integer>`）の値で、その型のメソッド・拡張 `for`・計算を使えるようにした（前はコンパイルエラー）。[ADR-033](adr/ADR-033-bounded-by-library-types.md)。ライブラリ 0.1.13）

**2026-12-29（7 回目）**：まだ対応していないクラス・メソッドを、書き間違いのように知らせないようにした（「BigInteger（java.math.BigInteger）は Java にはありますが、このツールはまだ対応していません」。英語も）。台帳 XR-074。[ADR-034](adr/ADR-034-unsupported-names.md)。ライブラリ 0.1.14）

**2026-12-29（8 回目）**：台帳 XR-075 の続き。初期化ブロック・`import static`・`System.out.format`・`enum` の中の名前だけの `values()` などを足し、フィールドの初期化子がコンストラクタの引数を読む誤りを直した。[ADR-035](adr/ADR-035-initializer-blocks-and-static-import.md)。ライブラリ 0.1.15

**2026-12-29（9 回目）**：台帳 XR-075 の続き。メソッドの中のクラス（`class`・`record`・`enum`・`interface`）と `new ArrayList<>() {{ add(1); }}` を足し、自作の `Comparable` の配列が `Arrays.sort` でエラーなしに並ばない誤りを直した。[ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)。ライブラリ 0.1.16

**2026-12-29（10 回目）**：台帳 XR-075 の続き。`BigInteger` を足し（値は数として見せる）、`s == 'a'` のような比べられない型の `==` がエラーなしに `false` になる誤りを直した。[ADR-037](adr/ADR-037-big-integer.md)。ライブラリ 0.1.17

**2026-12-29（11 回目）**：台帳 XR-075 の続き。日付と時刻（`LocalDate`・`LocalTime`・`LocalDateTime`・`Period`・`Duration` など）を足し、`List.of(配列)` が配列 1 つのリストになる誤り、`enum` の `case` の書き間違いを見逃す誤りなどを直した。[ADR-038](adr/ADR-038-dates-and-times.md)。ライブラリ 0.1.18

**2026-12-30**：台帳 XR-082・XR-085 の Java の分（Visualizers-papers の評価の測り直しで見つかった違い）。エラーなしで本物と違う答えになる所を直した：`new String(char の配列)`・`StringBuilder` の `append(char の配列)` が `[C@…` になる、`Integer.toHexString('Z')` など int の引数に char を渡すと `0` になる。同じ原因を探して、`Character.isLetter(90)`（int を渡す形）・`Arrays.fill(double の配列, 3)`・リストや文字列の位置に char を渡す形も直した。正しいのに止まる所も直した：初期化子のない `final`（`final int u; if (…) u = 1; else u = 2;`。2 回入れる・ループの中で入れるは javac と同じ文面の誤りにする）、`default` で例外を投げる `switch` の後の変数、`V<T extends Number>` への `V<?>`、`Function` を継いだ自作のインターフェースへのラムダ式。まだ対応していない `AbstractMap.SimpleEntry`・`implements LongSupplier`・`extends LinkedList<T>` は、書き間違いではなく「まだ対応していません」と知らせる（ADR-034 の続き）。新しい ADR はない（台帳 XR-069 のときと同じ扱い）。ライブラリ 0.1.19。

**2026-12-30（2 回目）**：`AbstractMap.SimpleEntry`・`SimpleImmutableEntry`（キーと値の組）を足した（台帳 XR-085 の Java の分の続き。[ADR-039](adr/ADR-039-simple-entry.md)）。型は `Map.Entry` として読み、値は `Map.Entry` と同じ作りに種類の印を足すので、新しいノード型・値の JSON の形はない。ライブラリ 0.1.20。

**2026-12-30（3 回目）**：`Map.Entry.comparingByKey()`・`comparingByValue()` を「まだ対応していません」と知らせるようにした（前は「Map に Entry はありません」という書き間違いの知らせだった。`check.js` の `callType` の始め。ADR-034 の例 7 のテスト）。インタープリター単体 0.1.21。

**2026-12-31**：0.1.19〜0.1.21 で見つけて直していなかった違いを直した（田中さん「直していない違いも直してください」）。(1) `AbstractMap.SimpleEntry`・`SimpleImmutableEntry` を `Map.Entry` の下の別々の型にした（ADR-039 の決定を直した。文面の型の名前が本物と同じになり、本物では通らない代入・キャスト・`==` が誤りになる）。(2) `final` かどうかを名前でなく変数ごとに持つ（`Locals` の `info` の `final`）：`final` の引数・`catch`・拡張 `for` の変数への代入を誤りにし、別のブロックの同じ名前の変数を誤って止めない。(3) 内側のループの中の `final` への代入で外のループに戻る形の文面を `javac` に合わせた（`checkBlankFinals` の `firstAssign` の `nested`）。(4) 上限がラッパー型のキャプチャ・型パラメータの値の計算（`check.js` の `boxView`・`unboxType`）。インタープリター単体 0.1.22。

**2026-12-31（2 回目）**：0.1.22 で見つけて直していなかった違いを直した（田中さん「直していない違いも直してください」）。(1) 組み込みの総称の型の型引数の数（`Map<String>`・`String<Integer>`）：本物の JDK から作る表に型パラメータの数 `ARITY` を足した（`tests/tools/KnownNames.java`・`scripts/gen-known-names.mjs`・`known-names.js` の `typeArity`。検査は `check.js` の `knownType`）。(2) キャプチャ・型パラメータの値の `switch` の `case` の定数（`checkOpenSwitch`）。(3) import なしの `SimpleEntry`（`parse.js` の `bareNested`）。(4) 総称の static メソッドの結果を合わない型に入れたときの文面（`STATIC_GENERIC`・`incompatibleValue`。`return` にも）。(5) 比べる途中で見つけた元からの誤り：`new ArrayList<>(コレクション)` などの写す元の要素の型を調べていなかった（`ArrayList<String>` に `Integer` が入った。`checkCopyElems`）。インタープリター単体 0.1.23。
