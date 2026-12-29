# ADR-033: 境界が組み込みの型の型パラメータの値で、その型のメソッドを使えるようにする

- ステータス: 採用（2026-12-29、田中さん「T extends List<…> の値のメソッドも続けて進めてください」）
- 日付: 2026-12-29
- 台帳: なし（ADR-026 の作業で見つけた抜け）

## 背景

`static <T extends List<Integer>> int total(T xs)` の中で `xs.size()` を呼ぶと、「型パラメータ T の値には size(…) はありません」というコンパイルエラーになっていた。境界が自作のクラス・インターフェースと `Comparable` のときだけ、境界のメソッドを使えた（[ADR-015](ADR-015-generics.md)・[ADR-025](ADR-025-generic-interfaces.md)）。

### 本物（OpenJDK 21）で確かめたこと

- `T` の値は、境界の型の値として読める：メソッド・拡張 `for`・組み込みのメソッドの引数。境界が `Integer` なら計算もできる
- 境界が `List<? extends Number>` なら、`List<? extends Number>` の変数と同じく、要素を足せない
- `<E, T extends Collection<E>> E first(T xs)` の `E` は、渡した値の要素の型に決まる
- `T` の値へ、境界の型の値は代入できない（`T xs = new ArrayList<>();` は誤り）

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-033 例 1〜3」（直す前のコードで失敗することを確かめた）。

1. **境界のメソッドと拡張 for**：`<T extends List<Integer>>` のメソッドの中で、`for (int x : xs)` と `xs.size()` が動く。呼び出しは `<List<Integer>>total`、変数の型は `List<Integer>` と表示される
2. **要素の型が決まる**：`<E, T extends Collection<E>> E first(T xs)` のとき、`first(List.of(3)) + 1` は `4`
3. **できないことは誤りのまま**：`<T extends List<? extends Number>>` の値への `xs.add(1)` は、javac と同じ文面のコンパイルエラー

## 決定

- 静的な検査が、境界が組み込みの型の型パラメータの値を、メソッドの呼び出し・拡張 `for`・計算・組み込みのメソッドの引数の所で、境界の型として見る
- 実行は変えない（本物と同じ型消去。値は渡した物そのもの）

## 確かめ方

- `tests/cases/bounded_by_library_types.java`・`bounded_by_library_more.java` を、出力と変数の状態の変化で本物と比べる。誤りは `tests/compile-errors/bounded_*.java`
