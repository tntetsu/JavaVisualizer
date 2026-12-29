# ADR-037: `BigInteger`（桁あふれしない整数）と、`==` で比べられる型の組の検査

- ステータス: 採用（2026-12-29、田中さん「BigInteger の実装まで進めてください」「他の言語でもサポートしていればそれを参考にやってください」。範囲はこの ADR で決めた）
- 日付: 2026-12-29
- 台帳: XR-075（開発に使っていない題材でよく止まった未対応のうち、Java の分の続き）

## 背景

階乗・フィボナッチ数・最大公約数の題材は、`long` では桁があふれるので、`java.math.BigInteger` で書くことが多い。ほかの言語では、Python の `int` と JavaScript の `BigInt` が同じ役割で、どちらの可視化ツールも**ふつうの数として**見せている。Java もそれにならう。

確かめる中で、元からの誤りが見つかった。**`s == 'a'`（`String` と `char`）や `s == 5` のように、本物の Java ではコンパイルエラーになる `==` が、エラーなしで `false` になっていた**（下の例 4）。

### 本物（OpenJDK 21）で確かめたこと

- `BigInteger.valueOf(n)` は、-16〜16 なら同じ物を返す。`BigInteger.valueOf(5) == BigInteger.valueOf(5)` は `true`、`500` なら `false`
- 大きすぎる結果は `ArithmeticException: BigInteger would overflow supported range`（本物の上限は約 21 億ビット）
- `add`・`multiply`・`valueOf` などに合わない引数を渡したときの `javac` の文面は `no suitable method found for add(int)`（公開されていない同じ名前のメソッドがあるため）。`pow`・`compareTo` などは `method pow in class BigInteger cannot be applied to given types;`
- `==` の片方が基本型のとき、もう片方は取り出せるラッパー型でなければならない。`Object o` の `o == 5` も誤り（`bad operand types for binary operator '=='`）。参照型どうしは、同じ物を指すことがない組が誤り（`incomparable types: Integer and String`）

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-037 例 1〜4」（直す前のコードで失敗することを確かめた）。

1. **階乗**：`BigInteger r = BigInteger.ONE;` に `r = r.multiply(BigInteger.valueOf(i));` を繰り返すと、変数 `r` は `1`・`2`・`6` … と数で見える。30 の階乗は `265252859812191058636308480000000` と表示される
2. **`+` では足せない**：`a + b` はその行のコンパイルエラー（`bad operand types for binary operator '+'`）。`a.add(5)` も誤り（`BigInteger.valueOf(5)` にする）
3. **`==` と `equals`**：`BigInteger.valueOf(500) == BigInteger.valueOf(500)` は `false`、`equals` なら `true`
4. **比べられない型の `==`**：`String s` の `s == 'a'`・`s == 5` は、その行のコンパイルエラー。`Object` と `String`、`Number` と `Integer` のように、同じ物を指すことがある組は、これまでどおり比べられる

## 決定

- 値は、画面のどのビューでも 10 進の数で見せる（矢印や箱にはしない）。宣言の型は `BigInteger` と出る
- 計算は JavaScript の `BigInt` で行い、結果・例外の文面・`hashCode()`・`printf`（`%d`・`%,d`・`%x`）を本物とそろえる（`tests/bigint.test.js` が多くの組み合わせで比べる）
- 扱うもの：四則・`mod`・`pow`・`modPow`・`modInverse`・`gcd`・`sqrt`・比較・符号・ビットの演算・素数の判定・`toString(基数)`・`int`／`long`／`double` への変換・`valueOf`・`new BigInteger(文字列[, 基数])`・定数
- 結果の大きさは 1,677 万ビット（約 500 万桁）までとし、超えたら本物と同じ例外にする（本物の上限より小さい。ブラウザを止めないため）
- `==` の検査は、誤りだと分かる組だけを止める。このツールが関係を知らないクラスの組は、止めずに通す
- JSON の形は `{"type": "BigInteger", "value": "123"}`（値は文字列。`long` と同じく、数では桁が落ちるため）

## まだ扱わないもの

- `BigDecimal`（ほかの言語の可視化ツールに相当するものがない）
- `toByteArray`、乱数から作る `new BigInteger(ビット数, Random)`。使うと「まだ対応していません」と知らせる
- `LocalDate`（次に扱う）
