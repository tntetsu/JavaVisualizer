# ADR-020: record・可変長引数・try-with-resources・switch の型パターン

- ステータス: 採用（2026-12-12、田中さん「この案のとおり実装してください」）
- 日付: 2026-12-12
- 台帳: XR-052（小さい差をそろえる。Java の分）

## 背景

4 つとも開発でよく使う書き方だが、今は「まだ対応していません」で止まる（`record`・可変長引数・try-with-resources はパーサーの所、`switch` の型パターンは構文エラー）。ほかの言語では、可変長引数は JS・Py・Go、資源の後始末は Py の `with`・Go の `defer`・C++ のデストラクタ・Rust の `Drop`、レコードは Rust の `derive`・Go の構造体で動く（台帳 XR-052）。

`@lezer/java` は、`record`・可変長引数（`int... xs`）・try-with-resources は木にできるが、`switch` の型パターン（`case Integer i ->`・`case … when …`）は読めない。

## 利用者に見える例

```java
record Point(int x, int y) {
    Point { if (x < 0) throw new IllegalArgumentException("x < 0"); }
    int sum() { return x + y; }
}

static int sum(int... xs) {
    int s = 0;
    for (int x : xs) s += x;
    return s;
}

static String kind(Object o) {
    return switch (o) {
        case null -> "null";
        case Integer i when i > 10 -> "big " + i;
        case Integer i -> "int " + i;
        case String s -> "str " + s.length();
        default -> "other";
    };
}

Point p = new Point(1, 2);
System.out.println(p + " " + p.x() + " " + p.equals(new Point(1, 2)));   // Point[x=1, y=2] 1 true
System.out.println(sum() + " " + sum(1, 2, 3));                          // 0 6
System.out.println(kind(42) + " " + kind(3) + " " + kind("hey"));        // big 42 int 3 str 3
try (Res a = new Res("a"); Res b = new Res("b")) {                       // open a, open b
    System.out.println("body");                                         // body
}                                                                        // close b, close a（逆の順）
```

1. **record**：メモリのビューで、`p` はヒープの `Point{x=1, y=2}`（今のクラスのインスタンスと同じ形。`toString` の `Point[x=1, y=2]` とは書き方が違うのは、ほかのクラスと同じ）。`p.x = 3;` はコンパイルエラー（`cannot assign a value to final variable x`）。`toString`・`equals`・`hashCode`・`x()` などの読み出しは、本物と同じ結果。`p.x()` はメソッドの呼び出しで、「人」のステップは見出しの成分（`record Point(int x, int y)` の `int x`）に入って戻る（本物の Java のデバッガーも、読み出しのメソッドに入ると見出しの行に止まる）
2. **可変長引数**：`sum(1, 2, 3)` を呼ぶと、コールスタックのビューで `sum` のフレームの `xs` は `int[3]` の配列（`{1, 2, 3}`）。`sum()` は長さ 0 の配列。配列をそのまま渡す `sum(new int[]{4, 5})` も使える
3. **try-with-resources**：本体を抜けると、資源を逆の順に `close()` する。自作の `close()` は、ステップ実行で本体のあとに呼ばれる所に止まる（コールツリーにも出る。呼んだ所は資源の変数の名前）。本体の例外と `close()` の例外が両方起きたら、本体の例外が残り、`close()` の例外は `getSuppressed()` に入る（本物と同じ）
4. **switch の型パターン**：当てはまった `case` の所で「人」のステップが止まり、変数のビューにパターンの変数（`i`）が出る。`when` の条件も式として評価の順に見える（型は合ったが `when` が成り立たなかった `case` にも止まり、そこでも変数が見える）。`Object` の `switch` で `default` がないとコンパイルエラー（`the switch expression does not cover all possible input values`）。前の `case` に必ず当てはまる `case` を後ろに書くとコンパイルエラー（`this case label is dominated by a preceding case label`）

## 決定

- **record**：パーサーが `record` を、`private final` のフィールド・正準のコンストラクタ（コンパクトなコンストラクタはその中で先に実行し、終わったら引数の値をフィールドに入れる）・読み出しのメソッド（本体は `return this.x;`、位置は見出しの成分）を持つ `static final` な入れ子のクラスに変える（書いたメソッドがあれば、そちらを使う）。`toString`（`Point[x=1, y=2]`）・`equals`（成分ごと）・`hashCode`（本物と同じ式。成分ごとに `31 * h + 成分のハッシュ`）は評価器が受け持つ。評価器・画面は今のクラスのまま。`implements` も使える。インスタンスのフィールドを足すのはコンパイルエラー（`field declaration must be static`）、成分への代入は正準のコンストラクタの中だけ
- **可変長引数**：メソッドの最後の引数 `T... xs` を `T[] xs` として扱い、静的な検査が呼び出しごとに「配列を渡す形」か「並べて渡す形」かを決め（本物の 3 段階の選び方の最後の段階）、評価器が並べた値から配列を作る。コンストラクタでも使える。最後でない所の `T...` はコンパイルエラー（`varargs parameter must be the last parameter`）
- **try-with-resources**：資源の宣言（`型 名前 = 式`・`var`・既にある変数の名前）を順に評価し、本体のあと（例外で抜けても）逆の順に `close()` を呼ぶ（JLS 14.20.3 の展開と同じ。`null` の資源は呼ばない）。`close()` の 1 回は `ResourceClose` のイベントとして記録し、メソッドの呼び出しと同じく「人」のステップが入る・戻る所に止まる。`AutoCloseable`（`java.lang`）・`Closeable`（`java.io`。`import` が要る）と `IOException` を組み込みに足す。`Scanner` も資源にできる。資源の型が `AutoCloseable` でなければコンパイルエラー（`incompatible types: try-with-resources not applicable to variable type`）、`close()` の検査例外を扱わなければ `unreported exception`、資源の変数への代入は `auto-closeable resource r may not be assigned`。`Throwable` に `getSuppressed()`・`addSuppressed()` を足す
- **switch の型パターン**：パーサーが読む前に、`case 型 名前`・`case 型 名前 when 条件` を同じ長さの名前（`$…$`）に置き換えて読み（位置はずらさない。文字列・コメントの中は置き換えない）、`when` の条件は、条件のほかを空白にしたソースを別に読んで木に戻す（位置は元のソースと同じ）。`case null`・`case null, default`・`default` と組み合わせられる。`List<?>` の形の型はワイルドカードを外して扱う。型が合ったら、その `case` を `CaseMatch` として記録し、その中でパターンの変数を作ってから `when` を評価する（本物の Java のデバッガーと同じく、変数は `case` の行の次の時点から見える）。値が `null` で `case null` がなければ、本物と同じくメッセージのない `NullPointerException`。網羅（`default` も、`switch` の値の型を受ける無条件のパターンもない）・支配（前の無条件のパターンの型の下の型・定数の `case`）は静的な検査が調べる。型パターンで網羅した `switch` 文は、`default` がなくても「最後まで進める」と数えない（`return` の忘れの判定）
- **まだ扱わないもの**：レコードのパターン（`case Point(int x, int y)`・`instanceof Point(var x, var y)`。「レコードのパターン（case 型(…)） はまだ対応していません」）、`sealed` のクラスとそれを使った網羅、ジェネリクスの `record`（`record Box<T>(T v)`）、基本型の値の `switch` の型パターン、`case` の `var` のパターンは「まだ対応していません」かコンパイルエラーのまま。既にある変数を資源にする形（`try (r)`）で、その変数が実質的に final かは調べない（本物はコンパイルエラーにする。動く範囲を広げる側のずれ）

## 実装で分かったこと

- 変数の状態の比較（JDI）では、`record` のコンパイラが作った `equals`・`hashCode`・`toString`（中身は `invokedynamic` の 1 つの呼び出し）のフレームは比べない（`tests/tools/TraceStates.java`）。読み出しのメソッドは本物にもフレームがあるので、こちらも本物と同じくメソッドとして呼ぶ（初めはフレームを作らずに値を返していたが、本物との比較で、呼んで戻った時点の状態が 1 つ足りなかった）
- JDI の MethodExit は `return` を実行した所の変数を読む（ブロックの中の変数も見える）。こちら側の比べる道具（`tests/tools/state-changes.js`）も、フレームを出る時点の変数を、最後に `return` を実行した所のものにした
- 1 行に書いた、例外で終わるメソッド（`static void f() { int x = 1; throw … }`）・JDK の中で投げた例外を 1 行の `try` で捕まえる形は、JDI の止まる所がこちらと違う（前からある比較の道具の差。画面の見せ方の差ではない）。テストのプログラムは行に分けて書いた
  - **2026-12-12 に直した**：差は、こちらの比べる道具（`tests/tools/state-changes.js`）が、例外で抜けるフレームでも抜ける時点の状態を記録していたためだった（本物の道具は、行の変わり目とふつうに戻る時点だけを記録するので、例外で抜けるときは記録しない）。例外で抜けるとき（フレームの最後のイベントがメソッドの本体の終わりでない）は記録しないようにし、1 行に書いた形を集めた `tests/cases/exceptions_one_line.java` が本物と一致した。あわせて、捕まえられない例外で終わるプログラム（`uncaught_*`。18 本）も、例外が起きるまでを比べるようにした（`Object.toString()` のハッシュ値は、本物では実行ごとに変わるので比べない）

## 確かめ方

- 本物の Java と、出力・例外と、変数の状態の変化の列（JDI）を比べる：`tests/cases/records.java`・`varargs.java`・`try_resources.java`（`.stdin` つき）・`switch_patterns.java`
- コンパイルエラーの行と `javac` の文面を比べる：`tests/compile-errors/` の `record_*`（4 種）・`varargs_*`（2 種）・`resource_*`・`closeable_no_import`・`autocloseable_no_close`（5 種）・`pattern_*`（9 種）
- 上の例 1〜4 を `tests/adr-examples.test.js` に ADR-020 例として足した（直す前のコードで 4 つとも失敗することを確かめた）
- サンプルは足さない（`record` は既存のサンプルの題材を変えないため）。マニュアル・README の「まだ使えないもの」から `record`・可変長引数・try-with-resources を外し、使える範囲に 4 つを足す
