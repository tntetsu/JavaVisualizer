# ADR-032: 総称メソッドの型引数を、代入先の型からも決める

- ステータス: 採用（2026-12-29、田中さん「残りの抜けの総称メソッドの型引数の推論も続けて進めてください」）
- 日付: 2026-12-29
- 台帳: なし（ADR-028 の作業で見つけた抜け）

## 背景

総称メソッドの型引数は、渡した値の型とラムダ式の本体の型からだけ決めていた（[ADR-015](ADR-015-generics.md)）。そのため、引数のない `rev()` の `T` が決まらず、`<T extends Comparable<T>>` の条件に合わないという誤りになっていた。同じ理由で、`List<Object> xs = one(1);` や、`List<Number>` の引数に `List.of(1, 2)` を渡す正しい書き方も、コンパイルエラーになっていた。

### 本物（OpenJDK 21）で確かめたこと

- 代入先・引数・`return`・`? :` の中・ラムダ式の本体で、入れる先の型が型引数を決める。`.` の前（`empty().size()`）と `var` では使わない
- 渡した値から決まる型より代入先が広ければ、代入先に合わせる（`List<Object> xs = one(1);` の `T` は `Object`）
- どう決めても入らないときの文面：`no instance(s) of type variable(s) T exist so that List<T> conforms to String`・`inference variable T has incompatible bounds`・`inference variable T has incompatible equality constraints Number,Integer`

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-032 例 1〜3」（直す前のコードで失敗することを確かめた）。

1. **代入先から決まる**：`static <T extends Comparable<T>> Comparator<T> rev()` のとき、`Comparator<String> c = rev();` が動く。コールスタックには `<String>rev` と出る
2. **広い型に合わせる**：`List<Number> xs = List.of(1, 2.5);` と、`List<Number>` を受け取るメソッドへの `List.of(1, 2)` が動く
3. **合わなければ誤り**：`static <T> List<T> empty()` のとき、`String s = empty();` はコンパイルエラーになる（前は、エラーにならずに進んだ）

## 決定

- 渡した値から決まる型を先に求め、決まらないもの・代入先が広い型を求めるものだけを、代入先から決める
- 引数の式は、呼ぶメソッドが決まってから、その引数の型で決め直す
- 型引数は見せ方（フレームの名前・変数の型）と検査にだけ使う。実行は本物と同じく型消去（ADR-015 のまま）

## まだ扱わないもの

- ストリームの途中の結果（`map`・`collect`）の型を、代入先から広げること

## 確かめ方

- `tests/cases/generic_target_inference.java`・`generic_poly_args.java`・`generic_lambda_return.java`（代入先がない所。ラムダ式の本体から決める）を、出力と変数の状態の変化で本物と比べる。誤りは `tests/compile-errors/infer_*.java`
