# ADR-005: Scanner で入力欄から読む

- ステータス: 採用（Phase 2）
- 日付: 2026-11-26

## 背景

入門の Java では、`Scanner` でキーボードから数や文字列を読むプログラムをよく書く（開発計画書 5 節の MVP）。JavaVisualizer はプログラムを最後まで実行してからステップ実行で見せるので、実行の途中で入力を待てない。PyVisualizer の `input()` と同じく、実行の前に入力欄に書いておいた内容を読む（PyVisualizer の ADR-007）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-005 例 1・2）。

```java
import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        String rest = sc.nextLine();
        String line = sc.nextLine();
        System.out.println(n + "[" + rest + "][" + line + "]");
    }
}
```

入力欄に `12` と `hello` を 2 行で書くと、`12[][hello]` と表示される。`nextInt()` は数だけを読み、行の残り（ここでは空）は次の `nextLine()` が返す（本物の Java と同じ。初学者がつまずきやすい所なので、そのまま見せる）。

- 入力欄に `five` と書いて `nextInt()` を呼ぶと、実行時エラー「入力欄の値を、読もうとした型（int など）として読めませんでした。java.util.InputMismatchException」
- 入力がもうないのに `nextLine()` を呼ぶと「入力欄に、読む値（行）がもうありません。java.util.NoSuchElementException: No line found」
- `import java.util.Scanner;`（または `import java.util.*;`）を書かないと、コンパイルエラー（`cannot find symbol`）。`Arrays` も同じ

## 決定

- 言語プロファイルを `supportsInput: true` にし、画面のソースペインに入力欄を出す。実行時に入力欄の内容を `JavaDebugger(source, { stdin })` に渡す（JSVisualizer の ADR-055 の入力欄）
- `new Scanner(System.in)` は、実行ごとに 1 つの入力（文字列と読んだ位置）を読み進める組み込みのオブジェクト。区切りは空白（`java.util.Scanner` の既定）
- メソッド：`nextInt`・`nextLong`・`nextDouble`・`nextBoolean`・`next`・`nextLine`・`hasNext`・`hasNextInt`・`hasNextDouble`・`hasNextLine`・`close`
- 例外は本物と同じクラス・同じメッセージ：数でない → `InputMismatchException`（メッセージなし）、`int` の範囲外 → `InputMismatchException: For input string: "99999999999"`、入力の終わり → `NoSuchElementException`（`nextLine` は `No line found`）
- 静的な検査：`Scanner`・`Arrays` は `java.util` のクラスなので、`import` がないとコンパイルエラーにする。`Scanner` のメソッドの戻り値の型も検査に使う（`int s = sc.nextLine();` はコンパイルエラー）
- 変数のビューでは、`Scanner` の値は `Scanner` と書く（中身は見せない）

## 確かめたこと

- 本物の Java と、入力つきの 5 本（`tests/cases/scanner_*.java`・`uncaught_*` と同じ名前の `.stdin`）の出力・例外が一致
- 変数の状態の変化の列も JDI と一致（`tests/tools/TraceStates.java` に入力を渡せるようにした。JDK のクラスのオブジェクトは型名だけで比べる）
- `import` の忘れ・`Scanner` の戻り値の型の誤りのコンパイルエラー 3 種が、`javac` と同じ行・同じ文面

## 追記（2026-12-12、採用：田中さんが案のとおりに決めた）：`new Scanner("1 2")`（文字列から読む）

### 背景

`new Scanner("10 20 30")` は、文字列を区切って読む書き方として、授業の例（入力欄を使わずに試す）でも開発（1 行を分けて読む）でも使う。いまは、**引数を見ずに入力欄を読む**ので、本物と違う結果を黙って出す（入力欄が空なら `NoSuchElementException`）。`new Scanner()`・`new Scanner(5)` も、本物はコンパイルエラーなのに通ってしまう。

### 利用者に見える例（本物の Java で確かめた）

```java
Scanner a = new Scanner("1 2\nhello world\n3.5");
int x = a.nextInt();                 // 1
int y = a.nextInt();                 // 2
a.nextLine();                        // 行の残り ""（入力欄のときと同じ）
String line = a.nextLine();          // "hello world"
double d = a.nextDouble();           // 3.5
System.out.println(a.hasNext());     // false
Scanner b = new Scanner("10 20 30");
int sum = 0;
while (b.hasNextInt()) sum += b.nextInt();   // 60
Scanner in = new Scanner(System.in);         // 入力欄（7）を読む。a・b とは別に読み進める
System.out.println(in.nextInt());            // 7
new Scanner("x").nextInt();                  // InputMismatchException（入力欄のときと同じ文面）
```

1. **文字列の Scanner は、その文字列だけを読む**。読む位置は Scanner ごと（入力欄の Scanner とも、ほかの文字列の Scanner とも別）。メソッド・区切り・例外は入力欄のときと同じ
2. `new Scanner(System.in)` は今のまま（どれも 1 つの入力欄を読み進める）
3. **メモリのビュー**：今のまま `Scanner` の 1 語（どこまで読んだかは見せない。入力欄の Scanner と同じ）
4. **誤り**：`new Scanner()` は `no suitable constructor found for Scanner(no arguments)`、`new Scanner(5)` は `no suitable constructor found for Scanner(int)`、`new Scanner(null)` は `reference to Scanner is ambiguous`（javac と同じ文面）。`null` の入った `String` の変数を渡すと、本物と同じ `NullPointerException: Cannot invoke "String.length()" because "s" is null`

### 決定

- `createScanner` に読む元（入力欄の `{ text, pos }` か、文字列から作った新しい `{ text, pos }`）を渡す。`new Scanner(文字列)` は Scanner ごとに新しい元を作る
- 静的な検査：`new Scanner(…)` の引数は `System.in`（`InputStream`）か `String` の 1 つだけ
- 見せ方（3）は、どこまで読んだかを見せる案（例：`Scanner("1 2|hello…")`）もあるが、入力欄の Scanner と見せ方が分かれ、画面の値の書き方を足すことになるので、今のままを勧める
- まだ扱わないもの：`useDelimiter`・`findInLine`・`new Scanner(File)`（ファイルは読めない）

### 確かめ方

- 上の例を `tests/adr-examples.test.js` に「ADR-005 追記 例」として足した（直す前のコードで 3 つとも失敗を確かめた）
- `tests/cases/scanner_from_string.java`（入力欄の Scanner と混ぜたもの・`.stdin` つき）・`uncaught_scanner_null_string.java`、`tests/compile-errors/` に `scanner_no_args`・`scanner_int_arg`・`scanner_null_ambiguous`。出力・例外・変数の状態の変化が本物と一致
