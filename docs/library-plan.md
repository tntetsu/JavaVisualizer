# インタープリター単体の配布の計画（java-interpreter）

- ステータス: 3 節は [ADR-017](adr/ADR-017-interpreter-library.md) で採用（2026-12-11。計画から変えた 3 つは ADR-017 の「計画から変えたこと」）。案は 2026-12-11、PyVisualizer のセッションで、JavaVisualizer のソースを読んで書き、田中さんの許可を取ってここに置いた）
- 出発点: PyVisualizer の [multilang-plan.md の 8 節](../../PyVisualizer/docs/multilang-plan.md)（言語で同じにする決めごと 10 個と手順 6 つ）・[library-plan.md](../../PyVisualizer/docs/library-plan.md)・ADR-019。この計画は、そこから **Java に固有の所だけ**を決める

## 1. ねらい

PyVisualizer と同じ。教育の研究者・教材の作り手が、ブラウザだけで Java のプログラムの実行過程（式の評価の単位のトレース）を取り出し、自分の可視化・自動採点・学習ログの分析に使えるようにする。本物の JVM で行ごとに記録する道具（Java Tutor など）はサーバーが要り、ライブラリとして埋め込めない。JavaVisualizer のエンジンはブラウザだけで動き、式の単位で記録し、javac の文面のコンパイルエラーまで出せるのが違い。

## 2. 今のエンジンで分かったこと（読んだ所）

| 事柄 | 今の作り | 配布で要ること |
|---|---|---|
| 実行の入口 | `runJava(source, { maxSteps, stdin, trackWrites })`（`src/engine/java-debugger.js`）。`parse` → `buildClasses` → `check`（静的な検査）→ `resetRandom` → 評価。返すのは `{ ast, trace, consoleLogs }` | 表の層 `run` が包む。`runJava` は変えない |
| 誤り | `JavaSyntaxError`（`line`・`column`・`javac`）、`JavaCompileError`（`loc`・`javac`）、`ExecutionError`（共通コア。`partialTrace`・`partialConsoleLogs`。原因の `cause` に `javaException`・`javaClass`） | `status` と `error` に振り分ける（3 節の 2） |
| 英語の文面 | エラーを作る所で `registerEnglish(日本語, 英語)` を呼び、ページ全体で 1 つの表（上限 2000 件）に入れる。画面は `messageToEnglish` で引く。`lang` の引数はない | 表の層は、表ではなく誤りのオブジェクトの欄から英語を作る（3 節の 3） |
| 値の表現 | ADR-002：`int` は number、`long` は BigInt、`double` は `JDouble`、`char` は `JChar`、`String` は `JString`（同一性を持つ）、配列は印つきの JS 配列、`List`・`Set` は印つきの配列、`Map`・`Entry`・ラムダ・オブジェクトは `__type__` で区別、`null` は null | 値の JSON の形（3 節の 4） |
| 値の表示 | `stringOf(v, rt)`（`println` と同じ。利用者の `toString()` を呼ぶので、実行時の `rt` が要る） | `repr` は `rt` が要る（3 節の 5） |
| 確認用の CLI | `scripts/run.mjs Main.java [入力のファイル]`。日本語のメッセージだけ | 表の層の上に書き直す（PyVisualizer と同じ） |
| 呼び出しの深さ | `MAX_CALL_DEPTH`（評価器）。あふれは `StackOverflowError`（catch できる） | 制限の節に書く |
| 乱数 | 実行ごとに `resetRandom()` | `java.util.Random(seed)` が JDK と同じ列になるかを確かめ、Known Limitations か保証の欄に書く |

## 3. 決めること（ADR-017 の案）

8 節の決めごとはそのまま使う（置き場所・export の名前・配布物の名前 `java-interpreter.js`・`java-interpreter-cli.mjs`・タグ `java-interpreter-vX.Y.Z`・Pages の `lib/`・既定は英語・`0.MINOR.PATCH`・前の Release と比べる道具）。Java で決めるのは次の 6 つ。

### 3.1 プログラムの形

`run(source)` の `source` は 1 つのファイルの中身。最初のクラスに `public static void main(String[] args)` が要る（今のエンジンと同じ。ファイル名とクラス名の一致は求めない）。複数のファイル・`package`・`import` の解決は扱わない（`import java.util.*;` などは今と同じに受け付ける）。

### 3.2 status と error

| 起きたこと | `status` | `error.type` | `error.message`（英語） | `error.message`（日本語） |
|---|---|---|---|---|
| 構文エラー | `syntax-error` | `SyntaxError` | javac の文面（`';' expected`）。ないときは英語の本文 | 「構文エラー（N行目）: 」を除いた本文 |
| コンパイルエラー（静的な検査） | `syntax-error` | `CompileError` | javac の文面（`incompatible types: possible lossy conversion from double to int`） | 同上（「コンパイルエラー（N行目）: 」を除く） |
| 捕まえられなかった例外 | `runtime-error` | 例外のクラスの完全な名前（`java.lang.ArithmeticException`） | `getMessage()`（`/ by zero`。null なら null） | 説明の文（「整数を 0 で割りました」）＋ `getMessage()` |
| `StackOverflowError` | `runtime-error` | `java.lang.StackOverflowError` | null | 深さの説明 |
| ステップ数の上限 | `step-limit` | `StepLimit` | `Step limit reached (N)` | 日本語の文 |
| エンジンの誤り | `internal-error` | JS の誤りの名前 | そのまま | そのまま |

- コンパイルエラーは 8 節の決めごとのとおり `syntax-error` に入れ、`error.type` で分ける（「実行の前に見つかった誤り」として、どの言語でも同じに扱える）
- 実行の途中で見つかるコンパイルエラー（`runJava` が `JavaCompileError` をそのまま投げる所）も `syntax-error` にし、`trace` は空にする
- `runtime-error` でも、そこまでの `trace`・`output` を返す（PyVisualizer と同じ）

### 3.3 英語の文面の作り方

`registerEnglish` の表（ページで 1 つ、上限 2000 件）は、画面が一度に 1 つのプログラムを見る前提の作り。ライブラリは 1 ページで何百回も `run` を呼ぶ（自動採点）ので、表を引くと古い分が押し出されて英語が取れないことがありうる。表の層は表を使わず、誤りのオブジェクトの欄から作る：

- 構文・コンパイルエラー：`e.javac ?? e.english ?? 日本語の本文`（`JavaSyntaxError` の第 5 引数 `english` を欄として持たせる。エンジンの変更は 1 行）
- 例外：`cause.javaClass` と、`getMessage()` の文面を新しい欄 `cause.javaMessage` に持たせる（今は `javaException`＝`toString()` の 1 行だけ。エンジンの変更は 1 行）

画面の振る舞いは変えない（test:dom で確かめる）。

### 3.4 値の JSON の形

8 節の 3（`type` で種類、入れ物は `items`・`entries`、オブジェクトは `class`・`attrs`、2 か所から指す所は `id`・`ref`）に合わせ、Java の型の名前を `type` に使う。

| Java | JSON |
|---|---|
| `int`・`short`・`byte` | 数そのまま（`3`） |
| `long` | `{ "type": "long", "value": "9223372036854775807" }`（いつもこの形。Java では `int` と `long` の違いに意味があるので、8 節の「64 ビットを超える整数」の形とは分ける） |
| `double` | `{ "type": "double", "value": 3.0 }`。`Infinity`・`-Infinity`・`NaN` は文字列 |
| `char` | `{ "type": "char", "value": "a" }` |
| `boolean`・`null` | そのまま |
| `String` | `{ "type": "String", "value": "hello" }`。**同じ `String` を 2 か所から指すときは `id`・`ref` を付ける**（`==` と `equals` の違いを、利用者が JSON から読めるように。ADR-002 例） |
| 配列 | `{ "type": "array", "elemType": "int", "items": [...] }`（2 次元は配列の配列） |
| `ArrayList`・`LinkedList` など | `{ "type": "list", "class": "ArrayList", "items": [...] }` |
| `HashSet`・`TreeSet` など | `{ "type": "set", "class": "HashSet", "items": [...] }`（並びはエンジンの反復の順） |
| `HashMap`・`TreeMap` など | `{ "type": "map", "class": "HashMap", "entries": [[k, v], ...] }` |
| `Integer` などの包み | 中の値と同じ形（エンジンが区別していなければ）。区別しているなら `{ "type": "Integer", "value": 3 }` — 実装のときにエンジンを見て決める |
| `enum` の定数 | `{ "type": "enum", "class": "Color", "name": "RED" }` |
| クラスのインスタンス | `{ "type": "object", "class": "Node", "attrs": { "val": 1, "next": null } }` |
| 例外 | `{ "type": "exception", "class": "java.lang.ArithmeticException", "message": "/ by zero", "attrs": {...} }` |
| ラムダ・メソッド参照 | `{ "type": "lambda", "repr": "..." }` |
| クラス（static の置き場） | `{ "type": "class", "name": "Main" }` |

### 3.5 repr（`toString()` を呼ぶ表示）

Java の表示（`println` と同じ文字列）は `stringOf(v, rt)` で、利用者の `toString()` を呼ぶので実行時の `rt` が要る。`runJava` は `rt` を返さない。案：

- `runJava` が内部の欄として `rt` も返す（エンジンの変更は小さい）。表の層は `result` に見えない形（`WeakMap`）で結びつける
- `repr(value, result)`：その実行の `rt` で、使い捨ての記録器（ステップ数 10,000 の上限、入力は空）に差し替えて `stringOf` を呼ぶ。実行の記録は変えない（8 節の 5）
- **注意**：`toString()` が static フィールドを読むと、読むのは**実行の終わりの**値（スナップショットの時点の値ではない）。`library.md` に書く
- `result` を渡さないとき：利用者のコードを呼ばずに作れる表示だけを返す。数・文字列・`List`・`Map` は `println` と同じ。利用者の `toString()` を持つオブジェクトは、JDK の既定の `Object.toString()` の形（`Node@1b6d3586`）。配列は `println(配列)` と同じ `[I@…` の形（ハッシュの数はエンジンの `hashCode` と同じにする）

ここが Python と違う唯一の API の差（Python の `repr(value)` は実行を渡さない）。export の名前は同じにし、第 2 引数を足す形にする。

### 3.6 トレースの欄

8 節の 4 の欄に加え、Java では変数の**宣言の型**がフレームにある（ADR-002 の Phase 1 の追記。画面の `varType`）。`traceToJSON` の `callStack` の各段か `env` に `types`（変数名 → 宣言の型）を足すかを決める。案：足す（`env` を出すときだけ。Java の教材では `int` と `double` の宣言が要る）。Java で足した `nodeType`（`VariableDeclaration`・`UpdateExpression`・`ThrowStatement`・`LoopBinding`・`CatchBinding`・`CaseMatch`・`FieldDeclaration`・`NewExpression`・`LambdaCall`・`DoWhileStatement` など）は `library.md` の表に書く。

## 4. 作るもの

PyVisualizer の写し（ファイルの名前は `py` を `java` に）：

| ファイル | 中身 | Python からの違い |
|---|---|---|
| `src/lib/java-interpreter.js` | `run`・`createDebugger`・`toJSON`・`repr`・`typeName`・`traceToJSON`・`VERSION`・`BUILD` | 3.2・3.3・3.5・3.6 |
| `src/lib/to-json.js` | 値の JSON・`repr` | 3.4 の表 |
| `src/lib/version.js` | `0.1.0` | |
| `scripts/build-lib.mjs` | esbuild（`@lezer/java`・共通コアを 1 つに）・`--release` の確かめ | ライセンスの表示に `@lezer/java` |
| `scripts/run.mjs` | 表の層の上に書き直し。`--lang`・`--max-steps`・`--trace`・`--no-env`・`--version`。入力は今と同じ第 2 引数のファイル（`--stdin` も足す） | 例外で終わったときの標準エラーは JVM と同じ 1 行（今と同じ） |
| `scripts/lib-releases.mjs`・`compare-lib-release.mjs`・`scripts/lib/unreleased.mjs` | そのまま写す（`py` → `java`） | |
| `lib/example.html` | 入力欄・実行・止まる所の表 | 例は `ArithmeticException` |
| `tests/library.test.js` | 配布物とソースの両方で振る舞いを流す、export の一覧、CLI、Chromium で利用例、説明の Known Limitations の例が本当に扱えない | `syntax-error` の `CompileError`、`String` の `id`・`ref`、`repr` の第 2 引数、`types` |
| `docs/library.md`・`library.en.md` | 使い方・API・トレースの形式・値の JSON・Known Limitations・制限・版と変更の記録 | |
| `.github/workflows/deploy.yml` | 公開のときだけ `lib-releases.mjs fetch web/lib` | |
| `scripts/build.mjs` | `web/lib/` を作る | |
| ほか | README（日英）の 1 節、`.gitignore` の `dist/`、直下の一覧のテスト、わざと壊す確認（mutation）の通り、doctor の知らせ、ADR-017、development-plan の行、sources-of-truth の行 | |

## 5. Known Limitations の作り方

- 構文：エンジンの「まだ対応していません」の一覧（`messages-en.js` の `WHAT_EN`。可変長引数・record・内部クラス・匿名クラス（0.1.8 で対応）・try-with-resources・ラベル付きの break など）
- 型：`float` は対応しない（ADR-002）
- API：エンジンが持つ JDK のクラス・メソッドの一覧と、本物の JDK（`javap java.lang.String` など）を比べ、教材でよく使うのに持っていないものを表にする（Python の `dir(builtins)` と比べたのと同じ考え）
- そのほか：複数のファイル・`package`・ファイルの読み書き・スレッド・リフレクション
- 表の各行の例のコードが本当に扱えないことを、テストが確かめる（PyVisualizer と同じ）
- 調べる中でエンジンの抜け（英語の文面の違いなど）が見つかったら、0.1.0 では Known Limitations に書き、直すかは田中さんに尋ねる（PyVisualizer の 0.1.1 と同じ流れ）

## 6. 進め方

1. 済み：この計画を JavaVisualizer に置いた（2026-12-11、田中さん「はい、JavaVisualizer に置いてください」）
2. 実装は **JavaVisualizer で起動したセッション**で行う（コード・テスト・CI を変えるので。JavaVisualizer の CLAUDE.md と hooks を効かせる）。そのセッションが、この計画をもとに ADR-017 の案を書いて田中さんに見せる（3 節の 3.4・3.5・3.6 は案のまま確かめてもらう）
3. 実装 → いつものハーネスの確認（coverage:check・test:dom・わざと壊す確認（mutation）。重い確認はほかのリポジトリと重ねない）→ コミット
4. push・Release（`java-interpreter-v0.1.0`）・公開は、そのたびに田中さんの確認を取る
5. 済んだら PyVisualizer の multilang-plan.md の 8 節に、Java で決めたこと（`long` の形・`String` の `id`・`repr` の第 2 引数・`types`）を「言語に固有の例」として書き足す（C/C++・Go への写しの出発点を育てる）

見積もり：PyVisualizer では計画から 0.1.0 の公開まで 1 日。Java は写す物がそろっているので、実装は半日〜1 日。3.3・3.5 のエンジンの小さな変更（欄を 3 つ足す）のほかは、エンジンを変えない。

## 7. エンジン・共通コアが変わったとき

PyVisualizer の library-plan.md の 7 節と同じ（Release に出していない変更を doctor が知らせる、版を出す前に `compare-lib-release.mjs` で前の Release と比べる、共通コアのタグを上げたら PATCH を上げるかを判断する、古い版は直さない）。Java に固有の追加はない。
