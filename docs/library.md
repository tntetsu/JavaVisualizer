# java-interpreter：Java のインタープリター単体（ライブラリ・CLI）

> [English](library.en.md)

JavaVisualizer のエンジンを、画面とは別に「Java のインタープリター単体」として配るもの（[ADR-017](adr/ADR-017-interpreter-library.md)）。Java のプログラムを**ブラウザだけで**実行し、実行の過程（トレース）を**式の評価の単位で**返す。自分の可視化・自動採点・学習ログの分析に組み込める。

- 本物の JVM で行ごとに記録する道具はサーバーが要り、ライブラリとして組み込めない。こちらはブラウザだけで動き、式の単位で記録し、`javac` と同じ文面のコンパイルエラーまで出す
- 中身は JavaVisualizer の画面と同じエンジン（本物の Java（OpenJDK 21）と出力・例外・変数の状態の変化を比べるテストで確かめている）。ステップ実行の「人」の単位の止まる所も画面と同じ
- **0.x の版では、トレースの形式は変わりうる**。研究で結果を再現したいときは、版を固定した URL を使う

## 使い方

### ブラウザ

1 つの ES モジュールで、ほかに何も要らない（共通コアと `@lezer/java` を中に含めている）。

```html
<script type="module">
  import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-0.1.23.js';

  const result = run(`public class Main {
    public static void main(String[] args) {
        int x = 1 + 2 * 3;
        System.out.println(x);
    }
}`);
  console.log(result.status);        // 'ok'
  console.log(result.output);        // ['7']
  console.log(result.trace.length);  // 式の評価の単位のイベントの数
</script>
```

| URL | 中身 |
|---|---|
| `https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-X.Y.Z.js` | その版（変わらない。研究にはこちら） |
| `https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter.js` | 出した最新の版（版を上げると中身が変わる） |
| `https://tntetsu.github.io/JavaVisualizer/lib/example.html` | 最小の利用例（コードを書いて実行し、トレースを表にする。HTML 1 枚） |

### Node

[GitHub の Release](https://github.com/tntetsu/JavaVisualizer/releases) から `java-interpreter-X.Y.Z.js` を取ってきて import する（npm にはまだ出していない。Node 22 以上）。

```js
import { run } from './java-interpreter-0.1.23.js';
const { status, output, error } = run(source, { stdin: '3\n4\n' });
```

### CLI

Release の `java-interpreter-cli-X.Y.Z.mjs`（ライブラリを中に含めた 1 ファイル）。

```bash
node java-interpreter-cli-0.1.23.mjs Main.java                  # 出力を表示する
node java-interpreter-cli-0.1.23.mjs Main.java input.txt        # Scanner が input.txt を読む（--stdin input.txt も同じ）
node java-interpreter-cli-0.1.23.mjs Main.java --trace out.json # トレースを JSON で書く（traceToJSON の形）
```

| 選択肢 | 意味 |
|---|---|
| `--stdin FILE` | Scanner が読む入力のファイル（2 つ目の引数と同じ） |
| `--lang en\|ja` | エラーメッセージの言語（既定 `en`） |
| `--max-steps N` | 記録するイベントの数の上限（既定 2,000,000） |
| `--trace FILE` | `{ version, status, output, error, trace }` を JSON で書く |
| `--no-env` | `--trace` で、各イベントの変数（`env`）と型（`types`）を省く |
| `--no-flows` | `--trace` で、各イベントのスレッドの写し（`flows`）を省く |
| `--version` | 版を表示する |

入力のファイルを省くと、`Main.stdin` があれば読む。プログラムの出力は標準出力、ほかのスレッドの捕まえられなかった例外の 1 行・エラー・イベントの数は標準エラーに出す。英語のエラーは本物と同じ形（例外は `Exception in thread "main" java.lang.ArithmeticException: / by zero` に行番号を添える。構文・コンパイルエラーは `Main.java:3: error: ';' expected`）。デッドロックと `shutdown()` を忘れたプールは、本物は終わらないので本物の文面がなく、`Deadlock: deadlock: no thread can proceed (…) (line 8)` の形。`--trace` のファイルは `{ version, status, output, stderr, error, races, trace }`。終了コードは、0 が正常、1 が Java の誤り・上限、2 が使い方の誤り。リポジトリの中では `node scripts/run.mjs` が同じもの。

## API

約束するのは、次の export だけ。エンジンの内部（値の内部の表現・AST の中身・`_` で始まるもの）は約束しない。

| export | 内容 |
|---|---|
| `run(source, options?)` | 実行して結果を返す。**Java の誤り（構文・コンパイル・例外）では投げない** |
| `createDebugger(result)` | `run` の結果からステップ実行の道具を作る（エラーで止まったトレースでも作れる） |
| `toJSON(value)` | トレースの値を、JSON にできる決まった形にする（下の「値の JSON の形」） |
| `repr(value, result?)` | `String.valueOf(value)`（`println` と同じ文字列）。`result` を渡すと利用者の `toString()` を呼ぶ |
| `typeName(value)` | 実行時の値の型の名前（`int`・`String`・`int[]`・`ArrayList<Integer>`・`Node`） |
| `traceToJSON(trace, options?)` | トレース全体を JSON にできる形にする（学習ログの保存用） |
| `VERSION` | 版（`'0.1.23'`） |
| `BUILD` | 作ったときの情報 `{ version, core, coreCommit, commit, source }`（共通コアのタグとコミット、JavaVisualizer のコミット） |

### run(source, options?)

`source` は 1 つのファイルの中身。最初のクラスに `public static void main(String[] args)` が要る（ファイル名とクラス名の一致は求めない）。複数のファイル・`package` の解決は扱わない（`import java.util.*;` などは受け付ける）。

| 選択肢 | 既定 | 意味 |
|---|---|---|
| `maxSteps` | 100,000 | 記録するイベントの数の上限（止まったときのトレースは、上限の近くで、少し多いことがある）。超えたら `status: 'step-limit'` で止まる（無限ループの対策） |
| `stdin` | `''` | `Scanner(System.in)` が読む文字列（足りなければ `NoSuchElementException`）。読んだ入力は出力に入らない（本物の Java に標準入力をパイプで渡したときと同じ） |
| `lang` | `'en'` | エラーメッセージの言語。`'en'` は `javac`・JVM と同じ文面、`'ja'` は初学者向けの日本語の説明 |

結果 `{ status, source, trace, output, stderr, consoleLogs, error, races }`：

| 欄 | 内容 |
|---|---|
| `status` | `'ok'`・`'syntax-error'`（構文エラー・コンパイルエラー）・`'runtime-error'`（捕まえられなかった例外）・`'step-limit'`・`'internal-error'`（エンジンの誤り。見つけたら知らせてほしい） |
| `trace` | イベントの配列（下の「トレースの形式」）。エラーのときも止まるまでのものを返す。`syntax-error` では空 |
| `output` | 標準出力の行の配列（`System.out.print` の断片は行にまとめる） |
| `stderr` | 標準エラーの行の配列（0.1.3 から）。いまは、`main` 以外のスレッドの捕まえられなかった例外の 1 行（`Exception in thread "Thread-0" java.lang.RuntimeException: boom`。本物と同じく標準エラーに書くもの。本物が続けて書くスタックの行は書かない） |
| `consoleLogs` | 出力の断片 `{ atIndex, level, text, eol }`。`atIndex` は出力したイベントの位置、`level` は `'log'`（標準出力）か `'error'`（標準エラー）、`eol: false` は行の途中で終わる断片 |
| `error` | `null`、または `{ type, message, line, column }`（下の表）。`message` は型と行を含まない本文（文面は版で変わりうる） |
| `races` | データ競合の候補 `[{ variable, write, loc, flow, prev: { write, loc, flow }, atIndex }]`（0.1.3 から。下の「スレッド」） |

| 起きたこと | `status` | `error.type` | `error.message`（`'en'`） | `error.message`（`'ja'`） |
|---|---|---|---|---|
| 構文エラー | `syntax-error` | `'SyntaxError'` | `javac` の文面（`';' expected`）。まだ対応していない構文は `records are not supported yet` など | 日本語の説明 |
| コンパイルエラー | `syntax-error` | `'CompileError'` | `javac` の文面（`incompatible types: possible lossy conversion from double to int`）。Java にはあるが、まだ対応していないクラス・メソッドは `… exists in Java, but it is not supported yet` | 日本語の説明 |
| 捕まえられなかった例外 | `runtime-error` | `getClass().getName()`（`'java.lang.ArithmeticException'`・入れ子のクラスは `'Main$E'`） | `getMessage()`（`'/ by zero'`。`null` なら `null`） | 説明と例外の 1 行（`整数を 0 で割りました。java.lang.ArithmeticException: / by zero`） |
| 呼び出しが深すぎる | `runtime-error` | `'java.lang.StackOverflowError'` | `null` | 深さの説明 |
| デッドロック（どのスレッドも進めない） | `runtime-error` | `'Deadlock'` | `deadlock: no thread can proceed (main waits for the lock of Object@…; Thread-0 waits for the lock of Object@…)` | 日本語の説明（どのスレッドが何を待っているか） |
| `shutdown()` を忘れたプール | `runtime-error` | `'PoolNotShutdown'` | `the program does not terminate: pool-1 was not shut down` | 日本語の説明 |
| ステップ数の上限 | `step-limit` | `null` | `Execution stopped: exceeded the maximum of N steps` | 日本語の文 |
| エンジンの誤り | `internal-error` | `null` | JavaScript の誤りの文面 | 同じ |

`'Deadlock'`・`'PoolNotShutdown'` は Java の例外ではなく、本物のプログラムが止まったまま終わらない所で、ここでは誤りとして終える（[ADR-023](adr/ADR-023-threads.md) の追記（ライブラリ））。`error.line` は、デッドロックは最後に動いていた所、`PoolNotShutdown` はプールを作った所。`main` 以外のスレッドの捕まえられなかった例外は、そのスレッドだけを終えて実行を止めない（本物と同じ）ので、`main` がふつうに終われば `status` は `'ok'` で、例外の 1 行は `stderr` に入る。`main` が捕まえられなかった例外で終わったときも、本物と同じく、ほかのスレッドが終わるまで動かしてから `runtime-error`（`main` の例外）で終える（0.1.5 から）。

実行の途中で見つかるコンパイルエラー（静的な検査の後で見つかるもの）も `syntax-error` で、`trace` は空。使い方の誤り（`source` が文字列でない、`lang` が違う）だけは `TypeError` を投げる。

### createDebugger(result)

`run` の結果を、前にも後ろにも 1 つずつたどる道具（トレースはもうできているので、戻るのも一瞬）。

| 操作 | 内容 |
|---|---|
| `stepIn()`・`stepBack()` | イベントを 1 つ進む・戻る |
| `stepOver()`・`stepOut()` | 今のノードの中を飛ばす・今のメソッドを出るまで進む |
| `humanStep()`・`humanStepBack()` | 「人」が読む単位（宣言・代入・条件・ループの各回・メソッドの呼び出しと戻り）で進む・戻る。JavaVisualizer の画面のステップのボタンと同じ所で止まる。止まる所は版で変わりうる |
| `continue(breakpoints)` | `[{ line: 3 }]` のような行に当たるまで進む |
| `getCurrentEvent()` | 今のイベント（終わっていれば `null`） |
| `getVariables('local' \| 'all')` | 今の変数（名前 → 値。値は `toJSON`・`repr` で読む） |
| `getCallStack()` | 今のコールスタック（スレッドがあるときは、今のイベントのスレッドのもの。ほかのスレッドは `getCurrentEvent().flows`） |
| `getConsoleOutput()` | 今までの出力の断片 |
| `isDone()` | 最後まで進んだか |
| `cursor`・`trace` | 今の位置・トレース（読むだけ） |

```js
const result = run(`public class Main {
    public static void main(String[] args) {
        int total = 0;
        for (int i = 0; i < 3; i++) {
            total += i;
        }
    }
}`);
const dbg = createDebugger(result);
for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
  console.log(dbg.getCurrentEvent().loc.line, repr(dbg.getVariables('all').total, result));
}
// 3 0 → 4 0 → 4 0 → 5 0 → 4 0 → 4 0 → 5 1 → …（for の条件・更新・本体の各回で止まる）
```

### repr・typeName

`repr(value)` は、利用者のコードを呼ばずに作れる表示を返す（数・文字列・`List`・`Map` などは `println` と同じ）。利用者の `toString()` を持つオブジェクトは、呼ばずに `Main$Node@?` と書く。

`repr(value, result)` は、その値を取り出した `run` の結果を渡すと、利用者の `toString()` を呼ぶ。

- 呼んでも、実行の記録（`trace`・`output`）は変わらない（使い捨ての記録器の上で呼ぶ。`toString()` の中の `println` も出力に入らない）
- `toString()` が例外を投げた・10,000 ステップで終わらないときは、呼ばない表示（`Main$Node@?`）を返す
- `toString()` が static フィールドを読むと、読むのは**実行の終わりの**値（その値を取り出したイベントの時点の値ではない）。`toString()` が static フィールドを書き換えると、次の `repr` に残る（トレースの値は変わらない）
- `Object.toString()` の `@` の後のハッシュの数は、いつも `?` にする（配列 `[I@?` も）。トレースの値は実行中の物の写しなので、実行中に `println` で出した数と同じ数を作れない
- スレッドの値は `Thread[#?,Thread-0,5,main]`（番号は `?`。グループはいつも `main` で、本物が終わったスレッドに書く空のグループにはしない）。プール・`Future`・`CountDownLatch`・`ReentrantLock` は、本物の `toString()` と同じ形（`java.util.concurrent.CountDownLatch@?[Count = 1]`）で、その値を取り出したイベントの時点の中身（0.1.3 から）

`typeName` の包みの型（`Integer` など）は、中のプリミティブの名前（`int`）になる（エンジンは箱のオブジェクトを作らない）。宣言の型は `traceToJSON` の `types` で分かる。

## トレースの形式

`trace` はイベントの配列。式や文の評価を始めるとき（`enter`）と終えたとき（`exit`）に 1 つずつ記録する。各イベントは、その時点の変数の写し（スナップショット）を持つので、どの時点にも戻れる（オムニシェント・デバッグ）。

| 欄 | 内容 |
|---|---|
| `phase` | `'enter'`（評価を始める）・`'exit'`（終える） |
| `nodeType` | ノードの種類（下の表） |
| `loc`・`end` | ソースの位置 `{ line, column }`（どちらも 1 始まり。`end` は最後の文字を含む）。`end` は式のノードだけで、文では `null`。ノードの文字列は、ソースを `loc` から `end` まで切り出す |
| `depth` | ノードの入れ子の深さ |
| `callDepth` | メソッドの呼び出しの深さ |
| `callStack` | コールスタック `[{ name, loc, args, callId }]`（`callId` は呼び出しごとの通し番号。同じメソッドの呼び出しを区別する。ラムダ式の本体は `lambda`） |
| `env` | 変数の写し。内側のスコープから順の、名前 → 値の配列（最後が static フィールドで、名前は `Main.count` の形。enum の定数も `Color.RED` の形で入る） |
| `types` | `traceToJSON` だけ：`env` に出てくる変数の宣言の型（名前 → `'int'`・`'Integer'`・`'List<String>'`）。包みの型と `int` の違い、`int` と `double` の宣言はここで分かる |
| `value` | 評価の結果（`exit` のときだけ。値は `toJSON`・`repr` で読む） |
| `matchIdx` | 対になる `enter`／`exit` の位置 |
| `flow`・`flows`・`races` | スレッド（下の「スレッド」） |

ほかの欄（`frameEnvs`・`globalBlockVars`・`flowFrames` など）は画面の都合のもので、約束しない（`traceToJSON` は書かない）。

### 例：`int x = 1 + 2 * 3;`

`main` の中にこの 1 行だけのプログラムは、16 個のイベントになる。

| 位置 | phase | nodeType | value |
|---|---|---|---|
| 0 | enter | Program | |
| 1 | enter | BlockStatement（`main` の本体） | |
| 2 | enter | VariableDeclaration | |
| 3 | enter | BinaryExpression（`1 + 2 * 3`） | |
| 4 | enter | Literal | |
| 5 | exit | Literal | `1` |
| 6 | enter | BinaryExpression（`2 * 3`） | |
| 7 | enter | Literal | |
| 8 | exit | Literal | `2` |
| 9 | enter | Literal | |
| 10 | exit | Literal | `3` |
| 11 | exit | BinaryExpression | `6` |
| 12 | exit | BinaryExpression | `7` |
| 13 | exit | VariableDeclaration | |
| 14 | exit | BlockStatement | |
| 15 | exit | Program | |

### スレッド

2 つ目のスレッドを `start()` してからのイベントに、次の欄が付く（スレッドを使わないプログラムのトレースには付かない）。欄の形は Go のインタープリター単体（go-interpreter）のゴルーチンと同じ。スレッドは止まる所（`join`・`Thread.sleep`・取れない鍵・`wait`・`Future.get`・`await`・スレッドの終わり）だけで切り替わり、同じプログラムはいつも同じトレースになる（[ADR-023](adr/ADR-023-threads.md)）。`Thread.sleep` は仮の時計で、本当には待たない。

| 欄 | 内容 |
|---|---|
| `flow` | 動いているスレッド（実行の流れ）の番号。1 が `main`、ほかは作った順ではなく `start()` した順 |
| `flows` | すべてのスレッド `[{ id, name, kind, state, wait, createdAt, loc, callStack }]`。`name` は本物の `getName()`（`main`・`Thread-0`・`pool-1-thread-1`）、`kind` は `'main'`・`'thread'`、`state` は `'running'`・`'runnable'`・`'waiting'`・`'done'`、`wait` は待っているものの短い英語（`'WAITING (join Thread-0)'`・`'TIMED_WAITING (sleep 100 ms)'`・`'BLOCKED (lock Counter@… held by Thread-0)'`・`'WAITING (Future of pool-1-thread-1)'` など。本物の `getState()` の名前で始まる）、`createdAt` は `start()` の位置（プールのスレッドは、そのスレッドを作った `submit`・`execute` の位置）。動いているスレッドの `loc`・`callStack` は `null`（イベントの `loc`・`callStack` がそのスレッドのもの） |
| `races` | データ競合の候補を見つけたイベントに `[{ variable, write, loc, flow, prev: { write, loc, flow } }]`。2 つのスレッドが、同期（`start`・`join`・`synchronized`・`AtomicInteger`・`ReentrantLock`・`CountDownLatch`・`Future.get`・`ConcurrentHashMap` など）による「先に起きた」の関係なしに、同じフィールド（またはコレクション）を読み書きし、片方が書き込みの組。`variable` は画面の名前（`Main.count`）。同じ場所は 1 回だけ。結果の `races` にも、見つけたイベントの位置 `atIndex` つきで集める |

`createDebugger` の `getCallStack()`・`getVariables()` は、今のイベントで動いているスレッドのもの。止まっているスレッドのメソッドの名前と引数は `flows` の `callStack` で分かる（変数は、そのスレッドが動いたときのイベントで読む）。データ競合は実行を止めない（決まった順で動くので、値が失われることもない。印だけ）。`flows` はスレッドの数 × イベントの数だけ大きくなるので、`traceToJSON(trace, { flows: false })` で省ける。

### ノードの種類

意味が同じ構文には JavaScript（ESTree）の名前を流用し、Java 固有の構文には新しい名前を足している。

| nodeType | Java |
|---|---|
| `Program` | プログラム全体（static フィールドの初期化と `main` の呼び出し） |
| `FieldDeclaration` | static フィールドの初期化 |
| `BlockStatement` | `{ … }`（メソッドの本体も） |
| `VariableDeclaration` | 変数の宣言（`int x = 1;`） |
| `ExpressionStatement` | 式文 |
| `AssignmentExpression`・`UpdateExpression` | 代入（`=`・`+=` など）・`++`／`--` |
| `Identifier`・`Literal`・`ThisExpression` | 名前・リテラル・`this` |
| `BinaryExpression`・`UnaryExpression`・`LogicalExpression` | 二項演算・単項演算・`&&`／`\|\|` |
| `ConditionalExpression`・`CastExpression`・`InstanceofExpression` | 条件演算子（`c ? a : b`）・キャスト・`instanceof` |
| `CallExpression`・`MemberExpression` | メソッドの呼び出し・フィールドと配列の要素 |
| `NewExpression`・`NewArrayExpression`・`ArrayExpression` | `new`（コンストラクタの呼び出し）・`new int[n]`・配列の初期化子 `{1, 2}` |
| `LambdaExpression`・`MethodReference` | ラムダ式・メソッド参照（`Integer::compare`） |
| `LambdaCall`・`LambdaBody` | 組み込みのメソッド（`forEach`・`sort` など）がラムダ式を呼ぶ 1 回・式だけのラムダ式の本体（[ADR-010](adr/ADR-010-lambdas.md)） |
| `IfStatement`・`WhileStatement`・`DoWhileStatement`・`ForStatement`・`ForOfStatement` | `if`・`while`・`do while`・`for`・拡張 `for` |
| `SwitchStatement`・`SwitchExpression`・`YieldStatement` | `switch` 文・`switch` 式・`yield` |
| `BreakStatement`・`ContinueStatement`・`ReturnStatement`・`EmptyStatement` | `break`・`continue`・`return`・`;` |
| `TryStatement`・`ThrowStatement` | `try`・`throw` |
| `SequenceExpression` | `for` の初期化・更新の `,` |
| `LoopBinding` | 拡張 `for` の各回のループ変数への代入（AST にはなく、記録するときだけ作る。[ADR-003](adr/ADR-003-ast-and-trace.md)） |
| `CatchBinding` | `catch` で例外を捕まえたところ |
| `CaseMatch` | `switch` の当てはまった `case`（[ADR-008](adr/ADR-008-interfaces-enums-switch.md)）。型パターン（`case Integer i`）は、型が合った所で作り、その中でパターンの変数を作る（`when` の条件はそのあと。[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)） |
| `IteratorCall` | 拡張 `for` が自作の `Iterable` の `iterator()`・`hasNext()`・`next()` を呼ぶ 1 回（位置は `:` の右の式。AST にはなく、記録するときだけ作る。[ADR-021](adr/ADR-021-user-iterables.md)） |
| `ResourceClose` | `try (資源)` が資源の `close()` を呼ぶ 1 回（位置は資源の変数の名前。AST にはなく、記録するときだけ作る。[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)） |

## 値の JSON の形

トレースの値はエンジンの内部の表現のままで、それは約束しない。`toJSON`・`traceToJSON` で、次の形にして読む（この形は約束する）。`toJSON` は利用者のコードを呼ばない。

| Java | JSON |
|---|---|
| `int`・`short`・`byte` | 数（`3`） |
| `long` | `{"type": "long", "value": "9223372036854775807"}`（いつもこの形） |
| `double` | `{"type": "double", "value": 0.5}`（`Infinity`・`-Infinity`・`NaN` は文字列） |
| `char` | `{"type": "char", "value": "a"}` |
| `boolean`・`null` | 真偽値・`null` |
| `String` | `{"type": "String", "value": "hi"}` |
| `Integer`・`Long`・`Double` などの包み | 中のプリミティブと同じ形（`1000`）。宣言の型は `types` で分かる |
| `BigInteger` | `{"type": "BigInteger", "value": "265252859812191058636308480000000"}`（値は 10 進の文字列。0.1.17 から。[ADR-037](adr/ADR-037-big-integer.md)） |
| `LocalDate`・`LocalTime`・`LocalDateTime`・`Period`・`Duration` | `{"type": "LocalDate", "value": "2026-12-29"}`（`value` は `toString()`。`DateTimeFormatter` も同じ形で、`value` は書式の文字列。0.1.18 から。[ADR-038](adr/ADR-038-dates-and-times.md)） |
| 配列 | `{"type": "array", "elemType": "int", "items": [...]}`（2 次元は配列の配列。`elemType` は `"int[]"`） |
| `ArrayList`・`List.of` | `{"type": "list", "class": "ArrayList", "items": [...]}`（`List.of` は `"class": "List"`） |
| `LinkedList`・`Stack`・`ArrayDeque`・`PriorityQueue` | `{"type": "list", "class": "ArrayDeque", "items": [...]}`（`class` は作ったクラスの名前。並びは繰り返しの順＝本物の `println` と同じ。`Stack` は下から、`PriorityQueue` はヒープの配列の順。[ADR-019](adr/ADR-019-queues-and-stacks.md)） |
| `HashSet`・`TreeSet` など | `{"type": "set", "class": "HashSet", "items": [...]}`（並びは繰り返しの順＝本物と同じ） |
| `HashMap`・`TreeMap` など | `{"type": "map", "class": "HashMap", "entries": [[key, value], ...]}`（並びは繰り返しの順） |
| `Map.Entry` | `{"type": "entry", "key": ..., "value": ...}` |
| `StringBuilder` | `{"type": "StringBuilder", "value": "ab"}` |
| `Optional`・`OptionalInt` など | `{"type": "Optional", "value": ...}`（`type` はクラスの名前で、`OptionalInt` なども同じ形。空なら `value` がない） |
| `enum` の定数 | `{"type": "enum", "class": "Main$Color", "name": "RED"}` |
| オブジェクト | `{"type": "object", "class": "Main$Node", "attrs": {"val": 1, "next": null}}`（入れ子のクラスは `Main$Node`、匿名クラスは `Main$1`、メソッドの中のクラスは `Main$1Node`。匿名クラス・メソッドの中のクラスがとらえた外側の変数・外側の物は `attrs` に入れず、変数は、それを使うメソッドのローカル変数として `env` に出る。[ADR-028](adr/ADR-028-anonymous-classes.md)・[ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)）。`new ArrayList<>() {{ … }}` の値は、ふつうのリストと同じ形 |
| 例外 | `{"type": "exception", "class": "java.lang.ArithmeticException", "message": "/ by zero", "attrs": {...}}` |
| ラムダ式・メソッド参照 | `{"type": "lambda", "name": "(p, q) -> p - q"}`（`name` は画面の表示。版で変わりうる） |
| ストリーム | `{"type": "stream", "class": "IntStream"}`（中身は遅延評価なので書かない） |
| `Iterator` | `{"type": "iterator", "class": "Iterator"}`（どこまで進んだかは書かない。[ADR-018](adr/ADR-018-engine-gaps.md)） |
| `Collectors.toList()` など | `{"type": "collector", "kind": "toList"}` |
| 呼び出すメソッド（`fib(5)` の `fib`・`System.out.println` の値） | `{"type": "method", "name": "fib"}`（0.1.1 から。0.1.0 では組み込みのメソッドに JavaScript のソースが出ていた） |
| `Scanner` | `{"type": "builtin", "name": "Scanner"}`（0.1.1 から） |
| `getClass()`・`Dog.class` の値 | `{"type": "builtin", "name": "Class", "class": "Main$Dog"}`（`class` は `getName()` と同じ。0.1.9 から。[ADR-029](adr/ADR-029-override-and-getclass.md)） |

同じ物を 2 か所から指す所（循環を含む）は、初めの所に `"id": n` を付け、2 回目からは `{"type": "ref", "id": n}` と書く。**`String` も同じ**で、`==` で同じ `String` は `ref` になり、`equals` だけ同じ `String`（`new String("hi")`）は別の物として書く（`==` と `equals` の違いを JSON から読める）。文字列のリテラルは本物と同じく共有されるので、同じリテラルは `ref` になる。`enum` の定数・包みの型には付けない。`traceToJSON` では、1 つのイベントの中で番号をそろえる（イベントをまたいだ同じ物は書かない）。

`break`・`continue`・`yield` の文のイベントには `value` を書かない（0.1.1 から。0.1.0 では評価器の中の印が `unknown` の形で出ていた）。

`traceToJSON(trace, { env: false, flows: false })` は各イベントの `env`・`types`・`flows` を省く。`env` を含めると、イベントの数 × 変数の量だけ大きくなる（10 万イベントなら数百 MB になりうる）。

## 扱えないもの（Known Limitations）

### 構文・クラス・メソッド

次の例は、エラー（`syntax-error`）になる（`tests/library.test.js` が、ここの例が本当に扱えないことを確かめる。扱えるようにしたら、この表から外す）。例は `main` の中に書くもの（`static`・`record` で始まるものはクラスの中に書くもの）。

| もの | 例 | 結果 |
|---|---|---|
| `float` | `float f = 1.5f;` | CompileError（not supported） |
| ジェネリクスの `record` | `record Box<T>(T v) { }` | SyntaxError（not supported） |
| レコードのパターン | `Object o = 1; if (o instanceof Integer(int x)) { }` | SyntaxError（not supported） |
| `assert` | `assert 1 > 0;` | SyntaxError（not supported） |
| コレクションのメソッドを書き換える匿名クラス | `java.util.List<Integer> xs = new java.util.ArrayList<>() { public int size() { return 0; } };` | CompileError（not supported） |
| 匿名クラスの中のクラス | `Object o = new Object() { class In { } };` | SyntaxError（not supported） |
| `BigDecimal` | `java.math.BigDecimal b = null;` | CompileError（not supported） |
| 時刻 | `long t = System.currentTimeMillis();` | CompileError（not supported） |
| ファイルの読み書き | `java.io.File f = new java.io.File("a.txt");` | CompileError（not supported） |
| 並列のストリーム | `long n = java.util.List.of(1, 2).parallelStream().count();` | CompileError（not supported） |
| `CompletableFuture` | `java.util.concurrent.CompletableFuture<Integer> f = java.util.concurrent.CompletableFuture.supplyAsync(() -> 1);` | CompileError（not supported） |
| 仮想スレッド | `Thread t = Thread.ofVirtual().start(() -> { });` | CompileError（not supported） |
| スレッドの割り込み | `Thread t = new Thread(() -> { }); t.interrupt();` | CompileError（not supported） |
| 正規表現 | `java.util.regex.Pattern p = java.util.regex.Pattern.compile("a");` | CompileError（not supported） |

ほかに、複数のファイル・`package` の解決・リフレクション（`getClass()`・`Dog.class` の値で使えるのは `getName()`・`getSimpleName()`・`isInstance()` だけ）もない。`List.of(…)`・`keySet()`・ラムダ式など、本物では内部のクラスになる値の `getClass()` は「not supported」と知らせる。使える範囲の全体は [README の「使える Java の範囲」](../README.md#使える-java-の範囲) と同じ。

扱いが本物の Java と違うもの：

- 包みの型の `==`：同じ箱を 2 つの変数で指すとき（`Integer y = x; x == y`）、値が -128〜127 の外だと `false` になる（本物は `true`。[ADR-007](adr/ADR-007-collections-and-wrappers.md)）
- `Object.toString()`・配列の表示のハッシュの数は、本物と違う（実行中の `println` の数も本物とは違う。`repr` では `?`）
- スレッド（`Thread`・`synchronized`・`AtomicInteger`・`ExecutorService`・`wait`／`notify` など）：止まる所（`join`・`Thread.sleep`・取れない鍵・`wait`・`Future.get`・スレッドの終わり）だけで切り替えるので、いつも同じ順に動く（本物は実行ごとに順が変わりうる）。`Thread.sleep` は本当には待たない。デッドロックと、`shutdown()` を忘れたプールは、本物のように止まったままにならず、`runtime-error`（`'Deadlock'`・`'PoolNotShutdown'`）で終わる。`volatile` の見え方の違い（メモリモデル）・`Timer`・スレッドの優先度は扱わない（[ADR-023](adr/ADR-023-threads.md)）

### 実行

| 事柄 | 内容 |
|---|---|
| 呼び出しの深さ | `main` を含めて 2,000 段で `StackOverflowError`（本物の Java はもっと深くまで動く。[ADR-016](adr/ADR-016-common-core-depth.md)）。組み込みのメソッド（文字列の連結・`println`・`sort` など）の中から呼ぶ `toString`・`compareTo`・ラムダ式の入れ子は、ホストの JavaScript のスタックで、もっと浅い所で止まる |
| 実行の長さ | `maxSteps`（既定 100,000 イベント）で止まる。トレースはすべてメモリに持つので、大きくすると多くのメモリを使う |
| 乱数 | `Math.random()` は毎回同じ列（種 42 に決めてある。本物とは違う値）。`java.util.Random` は、種を決めれば（`new Random(42)`）本物と同じ列で、`Collections.shuffle(list, rnd)` も本物と同じ並び。種を決めない `new Random()`・`Collections.shuffle(list)` は実行ごとに変わる（[ADR-022](adr/ADR-022-java-util-random.md)） |
| 実行の並行 | 実行は同期的に最後まで行う（`run` は返るまで止まる）。長い実行で画面を止めたくないときは、Web Worker の中で呼ぶ |

## 版と変更の記録

版は `0.MINOR.PATCH`。JavaVisualizer の画面の公開とは別に数える。

- **MINOR**：約束した API・トレースの欄・値の JSON の形を、前と合わない形に変えたとき
- **PATCH**：形は同じで、同じプログラムのトレースの中身（止まる所・エラーの文面・新しく扱える構文）が変わるとき（共通コアを新しくしたときを含む）

古い版は直さない（バグを直したら新しい PATCH を出す）。版を固定した URL の中身は変わらない。

### 変更の記録

| 版 | 日付 | 内容 |
|---|---|---|
| 0.1.0 | 2026-12-11 | 最初の版。共通コア `multilang-core-2026.12.08` |
| 0.1.1 | 2026-12-11 | エンジンの抜けを直した（[ADR-018](adr/ADR-018-engine-gaps.md)）：入れ子のクラスの名前が `Main$E`、入れ子のクラスから外の static を名前だけで使える、`Arrays.sort`・`fill` の範囲の形、`iterator()`、`list.addAll(位置, …)`、`to` などを名前に使える、代入先のない `<>` の推論。値の JSON：メソッドの値を `method`（前は JS のソース）、`Scanner` を `builtin`、`break` などの文の `value` を書かない（前は `unknown`）。共通コアは同じ |
| 0.1.4 | 2026-12-13 | ラベルつきの `break`・`continue`（`break outer;`・`continue outer;`。ブロックなどループでない文のラベルへの `break` も。javac と同じ誤り `undefined label`・`not a loop label`・`label … already in use`。[ADR-027](adr/ADR-027-labeled-break-continue.md)）。新しいノード型は足さない（ラベルはトレースに出ない）。0.1.3 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 1 本は、新しく動くプログラム）。共通コアは同じ |
| 0.1.5 | 2026-12-13 | `main` が捕まえられなかった例外で終わっても、本物と同じく、ほかのスレッドが終わるまで動かしてから `runtime-error`（`main` の例外）で終える（0.1.4 までは `main` の例外の所で終えていた。[ADR-023](adr/ADR-023-threads.md) の追記（ライブラリ）の例 6）。その後にほかのスレッドが進めなくなったら、本物は終わらないので `'Deadlock'` で終え、`main` の例外の 1 行は `stderr` に入る。スレッドのないプログラムのトレースは同じ |
| 0.1.6 | 2026-12-28 | あふれたら `ArithmeticException` にする計算 `Math.addExact`・`subtractExact`・`multiplyExact`・`incrementExact`・`decrementExact`・`negateExact`・`toIntExact`・`absExact`（`int`・`long` の版）を足した。`Math::max`・`Math::addExact` などのメソッド参照が `cannot find symbol` で止まっていたのを直した。日本語の `error.message` は、`ArithmeticException` の説明をメッセージに合わせる（いつも「整数を 0 で割りました」だった。プログラムが自分で作ったものには付けない）。0.1.5 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 2 本は、新しく動くプログラム）。共通コア `multilang-core-2026.12.15` |
| 0.1.7 | 2026-12-28 | `Math` のすべてのメソッドで、引数の数と型を本物と同じように検査する：`Math.sqrt("a")`・`Math.floorMod(1.5, 2)`・`Math.max(1)` や、型の合わないメソッド参照（`Function<String, Double> f = Math::sqrt;`）は `syntax-error`（0.1.6 までは `NaN` などを出して動いていた）。`null` のラッパー型を渡すと `NullPointerException`。`Math.floorMod(long, int)` は本物と同じく `int` を返す（前は `long` で、`int x = Math.floorMod(5L, 2);` が誤って `syntax-error` になっていた）。0.1.6 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違うのは、`null` のラッパー型を渡す新しい題材 1 本）。共通コアは同じ |
| 0.1.8 | 2026-12-29 | 匿名クラス（`new Comparator<String>() { … }`・`new Animal("Pochi") { … }`。[ADR-028](adr/ADR-028-anonymous-classes.md)）と、`implements Function<…>` など `java.util.function` のインターフェースの実装を足した。エラーなしで本物と違う答えになっていたものを直した：`split` は終わりの空の文字列をすべて捨てる（`",,".split(",").length` は 0）・上限の引数・Java の正規表現の `\s` など（まだ置き換えられない書き方は「not supported」と知らせる）、`Character.isWhitespace`・`strip`・`isBlank`・`trim`・`Scanner` の区切りの空白の範囲。正しいのに `syntax-error` などになっていたものを直した：`new HashMap<A, List<B>>()` の `>>`、`String args[]`・`int board[][]`、`Integer[]` を `Object[]` として渡す（違う型の要素を入れると `ArrayStoreException`）、`(double)` を `Integer` に付けるキャスト、`Long.valueOf`、`null` の入った `String` の変数の連結（`s + 1` は `null1`）、継いだ総称クラスのフィールドの型。`Integer.parseInt(5)` のような引数の型の誤りと、インターフェースのメソッドの `public` の付け忘れは、javac と同じ `syntax-error` にした。プログラムが書き換えた `getMessage()` を、例外の表示に使う。`NullPointerException` の説明のクラスの名前を本物に合わせた（`Main$Box.get()`。前は `Box<T>.get()`）。0.1.7 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 9 本は、どれもこの版で足した題材）。値の JSON の形・共通コアは同じ |
| 0.1.9 | 2026-12-29 | `@Override` の付け間違いと、同じメソッド・コンストラクタ・フィールドの二重の宣言を、javac と同じ `syntax-error` にした（前は、エラーなしで動いていた）。値の `getClass()`（`getName()`・`getSimpleName()`・`==`・`equals`）を足した（[ADR-029](adr/ADR-029-override-and-getclass.md)）。直したもの：自作のクラスの中で `hashCode()`・`getMessage()` など継いだメソッドを受け手なしで呼ぶとエラーになる、`super.toString()` が `StackOverflowError` になる、`hashCode()` を書き換えたクラスの `println` が本物（`Main$P@1f`）と違う、`implements Comparable<C>` に `compareTo(Object)` だけを書いたものを通す、2 段に継いだ例外の `super(m)` の直後に、外側のコンストラクタの `this` のメッセージが古いまま見える。0.1.8 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 2 本は、この版で足した題材）。値の JSON の形は `getClass()` の値が増えただけで、ほかは同じ。共通コアは同じ |
| 0.1.10 | 2026-12-29 | クラスリテラル（`Dog.class`・`int[].class`・`List.class`。`getClass()` と同じ値で、`isInstance` と `synchronized (Main.class)` も）と、`java.util.Objects`（`hash`・`equals`・`hashCode`・`toString`・`isNull`・`nonNull`・`requireNonNull`・`requireNonNullElse`）を足した（[ADR-030](adr/ADR-030-class-literals-and-objects.md)）。トレースでは、クラスリテラルは `Literal` のイベント。0.1.9 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 4 本は、この版で足した題材）。値の JSON の形・共通コアは同じ |
| 0.1.11 | 2026-12-29 | ラムダ式・メソッド参照のキャスト（`(Runnable) () -> …`。前は `ClassCastException`）と、`Iterable`・`AutoCloseable`・`Comparable` にラムダ式を入れる書き方（`Iterable<Integer> it = () -> xs.iterator();` を拡張 `for`・`forEach` で回す）を足した。ラムダ式の値の `instanceof` が、入れた先のインターフェースで決まるようにした（前は `Object` のほかはいつも `false`。[ADR-031](adr/ADR-031-lambda-value-types.md)）。値の JSON の形・共通コアは同じ。0.1.10 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 2 本は、この版で足した題材） |
| 0.1.12 | 2026-12-29 | 総称メソッドの型引数を、代入先・引数の型からも決めるようにした（[ADR-032](adr/ADR-032-target-typing.md)）。正しいのに `syntax-error` になっていたものを直した：`Comparator<String> c = rev();`（`<T extends Comparable<T>>`）、`List<Object> xs = one(1);`、`List<Number> xs = List.of(1, 2.5);`、`List<Number>` の引数に `List.of(1, 2)`、`Comparable<String> c = "a";`。戻り値の型が代入先に合わない呼び出し（`String s = empty();`）は、javac と同じ `syntax-error` にした。値の JSON の形・共通コアは同じ。0.1.11 で動いていた題材・サンプルのトレースは同じ（`scripts/compare-lib-release.mjs`。違う 2 本は、この版で足した題材） |
| 0.1.13 | 2026-12-29 | 境界が組み込みの型の型パラメータ（`T extends List<Integer>`・`T extends Map<K, V>`・`T extends Integer` など）の値で、その型のメソッド・拡張 `for`・計算を使えるようにした（[ADR-033](adr/ADR-033-bounded-by-library-types.md)。前は正しいのに `syntax-error`）。`<E, T extends Collection<E>>` の `E` を、渡した値の型から決める。値の JSON の形・共通コアは同じ。0.1.12 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 2 本は、この版で足した題材） |
| 0.1.14 | 2026-12-29 | まだ対応していないクラス・メソッド・フィールドを、書き間違いのように知らせないようにした（[ADR-034](adr/ADR-034-unsupported-names.md)）。`error.message` は、Java にあるものは `java.math.BigInteger exists in Java, but it is not supported yet`（前は `cannot find symbol`）、どちらか分からないものは `cannot find symbol (check the spelling; it may also just not be supported yet)`、書き間違いは前と同じ `cannot find symbol`。`status`（`syntax-error`）と `error.type`（`CompileError`）は変わらない。パッケージ名から書いた式（`java.util.concurrent.Executors.newFixedThreadPool(1)`）が動くようになった。値の JSON の形・共通コアは同じ。0.1.13 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`） |
| 0.1.15 | 2026-12-29 | 初期化ブロック（`static { … }`・`{ … }`。匿名クラスの中も）、`import static`（`max(1, 2)`・`PI`）、`System.out.format`、`enum` の中の名前だけの `values()`・`valueOf(…)`・`name()`・`ordinal()` を足した（[ADR-035](adr/ADR-035-initializer-blocks-and-static-import.md)）。**誤りの直し**：フィールドの初期化子が、同じ名前のコンストラクタの引数を読んでいた（`int x = 5; int y = x + 1; P(int x) { … }` の `y`）。新しいイベントのノード型 `InitializerBlock`（`static { … }`。中の文は `static { }` という名前のフレームで動く）。static の初期化の中の例外を、本物と同じ `ExceptionInInitializerError`（2 回目からは `NoClassDefFoundError`）にした。値の JSON の形・共通コアは同じ。0.1.14 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs` で比べた 314 件。違うのは、この版で足した題材だけ） |
| 0.1.16 | 2026-12-29 | メソッドの中で宣言する `class`・`record`・`enum`・`interface` と、`new ArrayList<>() {{ add(1); }}`（キュー・マップ・集合も）を足した（[ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)）。**誤りの直し**：自作の `Comparable`・`enum` の配列を `Arrays.sort(配列)` しても、エラーなしで並ばなかった（`null` や型の混ざった配列の例外も出なかった）。`NaN`・`-0.0`・大きな `long` の順、`run()` を書かない `extends Thread`・`new Thread(…) { … }` がコンパイルエラーになるのも直した。`{{ … }}` の中の文は `Main$1` という名前のフレームで動く。新しいイベントのノード型はなし。値の JSON の形・共通コアは同じ。0.1.15 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs` で比べた 324 件。違うのは、この版で足した題材だけ） |
| 0.1.17 | 2026-12-29 | `java.math.BigInteger` を足した（[ADR-037](adr/ADR-037-big-integer.md)）。値の JSON に `{"type": "BigInteger", "value": "…"}` の形が増えた。**誤りの直し**：`s == 'a'`・`s == 5`・無関係なクラスどうしの `==` など、本物ではコンパイルエラーになる比較が、エラーなしで `false` になっていた。新しいイベントのノード型はなし。共通コアは同じ。0.1.16 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs` で比べた 334 件。違うのは、この版で足した題材だけ） |
| 0.1.18 | 2026-12-29 | 日付と時刻（`LocalDate`・`LocalTime`・`LocalDateTime`・`Period`・`Duration`・`DayOfWeek`・`Month`・`ChronoUnit`・`DateTimeFormatter`）を足した（[ADR-038](adr/ADR-038-dates-and-times.md)）。値の JSON に `{"type": "LocalDate", "value": "2026-12-29"}` の形が増えた。**誤りの直し**：`List.of(配列)`・`Set.of(配列)`・`Stream.of(配列)` が、要素の並びでなく配列 1 つの並びになっていた。`Collectors.toMap(…, TreeMap::new)` の並びが違い、`groupingBy(…, TreeMap::new, …)` は内部のエラーで止まっていた。`enum` の `case` の書き間違いを、コンパイルエラーにした。新しいイベントのノード型はなし。共通コアは同じ。0.1.17 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs` で比べた 338 件。違うのは、この版で足した題材だけ） |
| 0.1.19 | 2026-12-30 | エラーなしで本物と違う答えになる所を直した（台帳 XR-082）：`new String(char の配列)`・`StringBuilder` の `append(char の配列)` が `[C@…` になる、`Integer.toHexString('Z')` など int の引数に char を渡すと `0` になる、`Character.isLetter(90)`（int を渡す形）、`Arrays.fill(double の配列, 3)`、リスト・文字列の位置に char。正しいのに止まる所を直した：初期化子のない `final`（`final int u; if (…) u = 1; else u = 2;`。2 回入れる・ループの中で入れるは javac と同じ文面の誤り）、`default` で例外を投げる `switch` の後の変数、`V<T extends Number>` への `V<?>`、`Function` を継いだ自作のインターフェースへのラムダ式。`AbstractMap.SimpleEntry`・`implements LongSupplier`・`extends LinkedList<T>` は「まだ対応していません」と知らせる（台帳 XR-085）。API・トレースの欄・値の JSON の形は同じ |
| 0.1.20 | 2026-12-30 | `AbstractMap.SimpleEntry`・`AbstractMap.SimpleImmutableEntry`（キーと値の組。`new AbstractMap.SimpleEntry<>(k, v)`）を足した（[ADR-039](adr/ADR-039-simple-entry.md)）。値の JSON の形は `Map.Entry` と同じ `{"type": "entry", …}`。完全な名前の `java.util.Map.Entry<K,V>` が読めるようになった。API・トレースの欄・値の JSON の形は同じ |
| 0.1.21 | 2026-12-30 | `Map.Entry.comparingByKey()`・`comparingByValue()` を、書き間違い（`cannot find symbol`）ではなく「まだ対応していません」と知らせるようにした（`java.util.Map.Entry.…` と、`import java.util.Map.Entry;` をした `Entry.…` も）。API・トレースの欄・値の JSON の形は同じ |
| 0.1.22 | 2026-12-31 | 本物と違う所を直した。**誤りにしていなかったもの**：`final` の引数・`catch (final …)` の変数・拡張 `for` の `final` の変数への代入、`Map.Entry` の値や `SimpleImmutableEntry` の値を `AbstractMap.SimpleEntry` の変数に入れる・キャストする・`==` で比べる。**正しいのに止まっていたもの**：上限がラッパー型のワイルドカード・型パラメータの値の計算（`V<? extends Integer>` の `v.get() + 1`・`int k = v.get();`）、別のブロックの `final` の変数と同じ名前の変数への代入。**文面**：`AbstractMap.SimpleEntry` は `Map.Entry` の下の別の型になり、変数の型と誤りの文面は `SimpleEntry<String,Integer>`（[ADR-039](adr/ADR-039-simple-entry.md)）。内側のループの中で `final` の変数に入れて外のループへ戻る形の文面を `javac` に合わせた。API・トレースの欄・値の JSON の形は同じ（トレースの変数の型の欄 `varTypes` の `Entry<…>` が、`SimpleEntry` の変数では `SimpleEntry<…>` になる） |
| 0.1.23 | 2026-12-31 | 本物と違う所を直した。**誤りにしていなかったもの**：`ArrayList<String>` に `Integer` のリストを写す `new ArrayList<>(…)`（マップ・集合・キューも。エラーなしで、中身が型と食い違っていた）、組み込みの総称の型の型引数の数（`Map<String>`・`String<Integer>`）、ワイルドカード・型パラメータの値の `switch` の `case` の定数（`switch (v.get()) { case 3: … }`）、ほかの所で `AbstractMap.SimpleEntry` と書いたファイルの import なしの `SimpleEntry`。**文面**：総称の static メソッドの結果を合わない型に入れたとき（`ArrayList<String> x = List.of("a");`・`return List.of("a");`）の文面を `javac` に合わせた。API・トレースの欄・値の JSON の形は同じ |
| 0.1.3 | 2026-12-13 | 扱える Java を広げた：`java.util.Random`（種を決めれば本物と同じ列。[ADR-022](adr/ADR-022-java-util-random.md)）、`Arrays.asList`（配列を指すリスト。[ADR-024](adr/ADR-024-arrays-aslist-deeptostring.md)）、総称のインターフェース・総称クラスの継承（[ADR-025](adr/ADR-025-generic-interfaces.md)）、ワイルドカード（[ADR-026](adr/ADR-026-wildcards.md)）、`flatMap`（[ADR-011](adr/ADR-011-streams.md) の追記）、`new Scanner("…")`（文字列を読む。[ADR-005](adr/ADR-005-scanner-input.md) の追記）、スレッド（`Thread`・`synchronized`・`AtomicInteger`・`ExecutorService`・`Future`・`CountDownLatch`・`ReentrantLock`・`wait`／`notify`・`ConcurrentHashMap`。[ADR-023](adr/ADR-023-threads.md)）。結果に `stderr`（ほかのスレッドの例外の 1 行。`output` は標準出力だけ）と `races`、`consoleLogs` に `level`、イベントに `flows`・`races`（`flow` は 0.1.2 から書いていたが、説明に載せた）、`traceToJSON` に `flows: false`、CLI に `--no-flows`。デッドロックと `shutdown()` を忘れたプールは `runtime-error`（`'Deadlock'`・`'PoolNotShutdown'`）。値の JSON の形は同じ（スレッド・プール・`Future` などはオブジェクトの形）。あわせて、終わったスレッドの `toString()` のグループを本物と同じ空にした（`Thread[#3,Thread-0,5,]`）。0.1.2 で動いていた題材とテストのプログラムのうち、トレースが変わったのは 3 本で、どれも 0.1.2 の誤り：自作のインターフェースのラムダ式の値で `default` メソッドを呼ぶと、ラムダ式の本体を呼んでいた（出力が本物と違った。[ADR-025](adr/ADR-025-generic-interfaces.md)）、`new Scanner("…")` が文字列を読まず `InputMismatchException` になった、`new Scanner((String) null)` が `NullPointerException` にならなかった（`compare-lib-release.mjs`。違う 33 本のうち、ほかの 30 本は新しく動くプログラム）。共通コアは同じ |
| 0.1.2 | 2026-12-12 | 扱える Java を広げた：キュー・スタック（`ArrayDeque`・`LinkedList`・`Stack`・`PriorityQueue`。[ADR-019](adr/ADR-019-queues-and-stacks.md)）、`record`・可変長引数・try-with-resources・`switch` の型パターン（[ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)）、自作の `Iterable`・`Iterator`（[ADR-021](adr/ADR-021-user-iterables.md)）。新しいイベントのノード型 `ResourceClose`・`IteratorCall`。値の JSON の形は同じ（キュー・スタックはリストの形。record・自作のイテレーターはオブジェクトの形）。0.1.1 で動いていた題材とテストのプログラムのトレースは同じ（`compare-lib-release.mjs`。違う 14 本は、新しく動くプログラム）。共通コアは同じ |

## 作る人へ（このリポジトリの中の手順）

- 配布物を作る：`node scripts/build-lib.mjs`（`dist/` に今のソースの `java-interpreter.js`・`java-interpreter-cli.mjs`）。サイトのビルド（`scripts/build.mjs`）も `web/lib/` に置く（手元の確認用）
- 版を出す：`src/lib/version.js` の版と、この文書の変更の記録を書き、コミットしてから `node scripts/build-lib.mjs --release`（作業ツリーがきれい・共通コアの作業ツリーが CI のタグと同じ・タグがまだない、を確かめる）。前の版との違いは `node scripts/compare-lib-release.mjs` で見る。Release の作成（タグ `java-interpreter-vX.Y.Z`）は、田中さんの確認を取ってから
- 公開：公開のワークフローが、Pages の `lib/` を Release に出した版だけに置き換える（`scripts/lib-releases.mjs`）
- Release に出していない変更があると、`npm run doctor` が知らせる
- 計画と経緯は [library-plan.md](library-plan.md)、決定は [ADR-017](adr/ADR-017-interpreter-library.md)
