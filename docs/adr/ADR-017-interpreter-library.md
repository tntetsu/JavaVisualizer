# ADR-017: インタープリター単体の配布（java-interpreter）

- ステータス: 採用（2026-12-11、田中さん「はい，ＯＫです．進めてください」。[library-plan.md](../library-plan.md) の 3 節をもとに、エンジンのソースと照らし合わせて書き、計画から 3 つ変えた案のまま）
- 日付: 2026-12-11
- 関係：計画は [library-plan.md](../library-plan.md)。言語に依存しない決めごとは PyVisualizer の [multilang-plan.md](../../../PyVisualizer/docs/multilang-plan.md) の 8 節と [ADR-019](../../../PyVisualizer/docs/adr/ADR-019-interpreter-library.md)。値の表現は [ADR-002](ADR-002-java-value-representation.md)・[ADR-007](ADR-007-collections-and-wrappers.md)、英語の文面は [ADR-006](ADR-006-display-and-messages.md)

## 背景

JavaVisualizer のエンジン（`src/engine/`）を、画面とは別に「Java のインタープリター単体」として配る。ねらいは PyVisualizer の ADR-019 と同じで、教育の研究者・教材の作り手が、ブラウザだけで Java のプログラムの実行過程（式の評価の単位のトレース）を受け取り、自分の可視化・自動採点・学習ログの分析に使えるようにする。本物の JVM で行ごとに記録する道具はサーバーが要り、ライブラリとして埋め込めない。

言語に依存しない決めごと（multilang-plan.md の 8 節）は、そのまま使う：

- 置き場所はこのリポジトリの中。esbuild で共通コアと `@lezer/java` を中に含めた 1 つの ES モジュールにして、Pages の `lib/` と GitHub Release に置く。npm には出さない
- 公開する API の名前は Python と同じ（`run`・`createDebugger`・`toJSON`・`repr`・`typeName`・`traceToJSON`・`VERSION`・`BUILD`）。`run` は Java の誤りで投げず、`status` と `error` で返す
- 配布物は `java-interpreter.js`・`java-interpreter-cli.mjs`・`lib/example.html`。タグは `java-interpreter-vX.Y.Z`、版は `0.MINOR.PATCH`（MINOR は形が変わるとき、PATCH は形が同じでトレースの中身が変わるとき）
- Pages の `lib/` には Release に出した版だけを置く。エラーメッセージの既定の言語は英語（`lang: 'ja'` で初学者向けの日本語）
- 前の Release との比べ方・Release に出していない変更の知らせ方も、PyVisualizer の写し

今のエンジンをそのまま約束できない理由（[library-plan.md](../library-plan.md) の 2 節）：

- `runJava` は、構文・コンパイルエラーで `JavaSyntaxError`・`JavaCompileError` を、捕まえられなかった例外で共通コアの `ExecutionError` を投げる
- トレースの値は内部の表現（`long` は BigInt、`double` は `JDouble`、`String` は `JString`、オブジェクトは `{ __type__: 'JObject', cls, … }`。ADR-002）で、そのままでは JSON にできない
- 英語の文面は、エラーを作る所で `registerEnglish(日本語, 英語)` を呼んでページで 1 つの表（上限 2,000 件）に入れ、画面が引いている。1 ページで何百回も `run` を呼ぶと、古い分が押し出されうる
- 値の表示（`println` と同じ文字列）は `stringOf(v, rt)` で、利用者の `toString()` を呼ぶので実行時の `rt` が要るが、`runJava` は `rt` を返さない

## 決定

Java で決めるのは次の 6 つ。

### 1. プログラムの形

`run(source)` の `source` は 1 つのファイルの中身。最初のクラスに `public static void main(String[] args)` が要る（今のエンジンと同じ。ファイル名とクラス名の一致は求めない）。複数のファイル・`package`・`import` の解決は扱わない（`import java.util.*;` などは今と同じに受け付ける）。

### 2. status と error

| 起きたこと | `status` | `error.type` | `error.message`（英語） | `error.message`（日本語） |
|---|---|---|---|---|
| 構文エラー | `syntax-error` | `SyntaxError` | javac の文面（`';' expected`）。ないときは英語の本文（「まだ対応していない構文」） | 「構文エラー（N行目）: 」を除いた本文 |
| コンパイルエラー（静的な検査） | `syntax-error` | `CompileError` | javac の文面（`incompatible types: possible lossy conversion from double to int`） | 「コンパイルエラー（N行目）: 」を除いた本文 |
| 捕まえられなかった例外 | `runtime-error` | 例外のクラスの完全な名前（`java.lang.ArithmeticException`） | `getMessage()`（`/ by zero`。null なら null） | 説明の文（「整数を 0 で割りました」）＋ `getMessage()` |
| `StackOverflowError` | `runtime-error` | `java.lang.StackOverflowError` | null（JVM と同じ） | 深さの説明（2,000 段。ADR-016） |
| ステップ数の上限 | `step-limit` | null | `Execution stopped: exceeded the maximum of N steps` | 共通コアの日本語の文（`[MaxSteps]` を除く） |
| エンジンの誤り | `internal-error` | null | JS の誤りの文面そのまま | 同じ |

- `error` は `{ type, message, line, column }`（Python と同じ欄）
- コンパイルエラーは `syntax-error` に入れ、`error.type` で分ける（「実行の前に見つかった誤り」として、どの言語でも同じに扱える）
- 実行の途中で見つかるコンパイルエラー（`runJava` が `JavaCompileError` をそのまま投げる所）も `syntax-error` にし、`trace` は空にする
- `runtime-error`・`step-limit` でも、そこまでの `trace`・`output` を返す
- `maxSteps` の既定は 100,000（今の `runJava`・Python のライブラリと同じ）

### 3. 英語の文面の作り方

表の層は `registerEnglish` の表を引かず、誤りのオブジェクトの欄から英語を作る。画面の振る舞いは変えない（test:dom で確かめる）。

- 構文エラー：`e.javac ?? e.english ?? 日本語の本文`。`JavaSyntaxError` に第 5 引数の `english` を欄として持たせる（今は表に入れるだけ。エンジンの変更は 1 行）
- コンパイルエラー：`e.javac ?? 日本語の本文`（`javac` の欄は今もある）
- 例外：`cause.javaClass`（今もある）と、`getMessage()` の文面を新しい欄 `cause.javaMessage` に持たせる（今は `javaException`＝`toString()` の 1 行だけ。エンジンの変更は 1 行）
- 上限：共通コアの `RangeError` を `[MaxSteps]` の印で見分け、表の層が英語の文を作る（PyVisualizer と同じ）

### 4. 値の JSON の形

8 節の 3（`type` で種類、入れ物は `items`・`entries`、オブジェクトは `class`・`attrs`、2 か所から指す所・循環は `id`・`ref`）に合わせ、Java の型の名前を `type` に使う。`toJSON` は利用者のコードを呼ばない。

| Java | JSON |
|---|---|
| `int`・`short`・`byte` | 数そのまま（`3`） |
| `long` | `{ "type": "long", "value": "9223372036854775807" }`（いつもこの形。Java では `int` と `long` の違いに意味があるので、8 節の「64 ビットを超える整数」の形とは分ける） |
| `double` | `{ "type": "double", "value": 3.0 }`。`Infinity`・`-Infinity`・`NaN` は文字列 |
| `char` | `{ "type": "char", "value": "a" }` |
| `boolean`・`null` | そのまま |
| `String` | `{ "type": "String", "value": "hello" }`。**同じ `String` を 2 か所から指すときは `id`・`ref` を付ける**（`==` と `equals` の違いを JSON から読めるように。リテラルは本物と同じく共有されるので、同じリテラルは `ref` になる） |
| `Integer`・`Long`・`Double` などの包み | **中のプリミティブと同じ形**（エンジンは箱を作らない。ADR-007）。`int` か `Integer` かは、決定 6 の `types` で分かる |
| 配列 | `{ "type": "array", "elemType": "int", "items": [...] }`（2 次元は配列の配列） |
| `ArrayList`・`List.of` | `{ "type": "list", "class": "ArrayList", "items": [...] }`（`List.of` は `"class": "List"`） |
| `HashSet`・`TreeSet` など | `{ "type": "set", "class": "HashSet", "items": [...] }`（並びはエンジンの反復の順＝本物と同じ。ADR-009） |
| `HashMap`・`TreeMap` など | `{ "type": "map", "class": "HashMap", "entries": [[k, v], ...] }` |
| `Map.Entry` | `{ "type": "entry", "key": k, "value": v }` |
| `StringBuilder` | `{ "type": "StringBuilder", "value": "ab" }`（中身が変わるので、2 か所から指すときは `id`・`ref`） |
| `Optional` | `{ "type": "Optional", "value": v }`（空なら `"value"` を持たない） |
| `enum` の定数 | `{ "type": "enum", "class": "Color", "name": "RED" }` |
| クラスのインスタンス | `{ "type": "object", "class": "Node", "attrs": { "val": 1, "next": null } }`（入れ子のクラスは `Main$Node`。変数の状態の比較の書き方と同じ） |
| 例外 | `{ "type": "exception", "class": "java.lang.ArithmeticException", "message": "/ by zero", "attrs": {...} }` |
| ラムダ・メソッド参照 | `{ "type": "lambda", "repr": "..." }` |
| ストリーム・`Collector` | `{ "type": "stream", "repr": "..." }`（中身は遅延評価なので出さない） |
| クラス（static の置き場） | `{ "type": "class", "name": "Main" }` |

### 5. repr（`toString()` を呼ぶ表示）

- `runJava` が内部の欄として `rt` も返す（エンジンの変更は小さい）。表の層は、`result` から見えない形（`WeakMap`）で結びつける
- **`repr(value, result)`**：その実行の `rt` で、使い捨ての記録器（10,000 ステップまで、入力は空）に差し替えて `stringOf` を呼ぶ。実行の記録は変えない。例外・終わらないときは、既定の表示
- 注意：`toString()` が static フィールドを読むと、読むのは**実行の終わりの**値（スナップショットの時点の値ではない）。`library.md` に書く
- `result` を渡さないとき：利用者のコードを呼ばずに作れる表示だけを返す。数・文字列・`List`・`Map` は `println` と同じ。利用者の `toString()` を持つオブジェクトと配列は、ハッシュの数の所を `?` にした形（`Node@?`・`[I@?`）
  - 計画では「ハッシュの数はエンジンの `hashCode` と同じにする」としていたが、エンジンのハッシュの数は実行ごとの表（`rt.hashes`。初めて求めた順に数を振る）から出るので、`rt` がないと同じ数を作れない。違う数を出すと、同じ物が違う数に見えて誤解を招くので、`?` にする
- export の名前は Python と同じにし、第 2 引数を足す形にする（Python の `repr(value)` は実行を渡さない。言語で違う唯一の API の差）

### 6. トレースの欄

8 節の 4 の欄に加え、Java では変数の**宣言の型**を出す：`traceToJSON` の `env` を出すとき、各フレームに `types`（変数名 → 宣言の型。`int`・`Integer`・`List<String>`）を足す（ADR-002 の Phase 1 の追記にある、画面の `varType` と同じ情報）。`env: false` のときは出さない。

Java で足した `nodeType`（`VariableDeclaration`・`UpdateExpression`・`ThrowStatement`・`LoopBinding`・`CatchBinding`・`CaseMatch`・`FieldDeclaration`・`NewExpression`・`LambdaCall`・`LambdaBody`・`DoWhileStatement` など）は、`library.md` の表に書く。

## 計画（library-plan.md の 3 節）から変えたこと

エンジンのソースと照らし合わせて、次の 3 つを直した。

1. **ステップ数の上限・エンジンの誤りの `error.type` を null にし、上限の英語の文面を PyVisualizer と同じにした**（計画は `StepLimit` と `Step limit reached (N)`）。PyVisualizer の ADR-019 は「上限・エンジンの誤りでは `null`」と決めて公開済みなので、言語で同じにする
2. **包みの型（`Integer` など）を「中のプリミティブと同じ形」に決めた**（計画は「実装のときに決める」）。エンジンは箱のオブジェクトを作らない（ADR-007）ので、`toJSON` からは区別できない。区別は決定 6 の `types` に任せる
3. **`result` なしの `repr` で、ハッシュの数を `?` にした**（計画は「エンジンの `hashCode` と同じ数」）。理由は決定 5

あわせて、計画の値の表になかった `Map.Entry`・`StringBuilder`・`Optional`・ストリームの形を足した（エンジンの `__type__` の一覧 `JEntry`・`JOptional`・`JStream`・`JCollector` と、`StringBuilder` を見て）。

## 実装のときにやること

- 決定 2〜6 の例を、ライブラリのテスト（実装のときに作る `library.test.js`）に置き、配布物とソースの両方で流す（`syntax-error` の `CompileError`、`String` の `id`・`ref`、`repr` の第 2 引数と `?` の形、`types`、`long` と包みの型）
- 決定 3 のエンジンの変更（欄を 2 つ・`rt` を返す）で、画面の表示が変わらないこと（`npm run test:dom`）
- 英語の文面が、表の層からと画面からで同じこと（今の `messageToEnglish` の結果と、表の層が欄から作った結果を、全テストのプログラムで比べる）
- `java.util.Random(seed)` が JDK と同じ列になるかを確かめ、Known Limitations か保証の欄に書く
- PyVisualizer の multilang-plan.md の 8 節に、Java で決めたこと（`long` の形・`String` の `id`・`repr` の第 2 引数・`types`）を「言語に固有の例」として書き足す（library-plan.md の 6 節の 5。PyVisualizer の更新なので、田中さんの許可を取ってから）

## 影響

- エンジンの変更は 3 つの欄だけ（`JavaSyntaxError` の `english`、例外の `javaMessage`、`runJava` の `rt`）。評価器・静的な検査は変えない
