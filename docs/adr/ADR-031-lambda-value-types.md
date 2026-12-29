# ADR-031: ラムダ式の値の型（キャストと `Iterable` へのラムダ式）

- ステータス: 採用（2026-12-29、田中さん「ラムダ式のキャストと Iterable へのラムダ式も続けて進めてください」）
- 日付: 2026-12-29
- 台帳: なし（ADR-029 の作業で見つけた抜け）

## 背景

- `(Runnable) () -> …` は、`Object` の変数に入れるときや、同じ名前のメソッドのどれを呼ぶかを決めるときに書く。これが `ClassCastException` になっていた。ラムダ式の値が、どのインターフェースのものかを持っていなかったため
- `Iterable<Integer> it = () -> xs.iterator();` は「関数型インターフェースではない」というコンパイルエラーになっていた。`Iterable` の抽象メソッドは `iterator()` の 1 つだけなので、本物では書ける

### 本物（OpenJDK 21）で確かめたこと

- キャストの型が、ラムダ式を入れる先の型になる。`Object o = (Runnable) () -> …;` の後、`o instanceof Runnable` は `true`、ほかのインターフェースは `false`。`UnaryOperator` に入れた値は `Function` でもある
- `Object o = () -> …;` は `incompatible types: Object is not a functional interface`
- `Iterable`・`AutoCloseable`・`Comparable` にはラムダ式を入れられる。`Iterator` は抽象メソッドが 2 つなので入れられない（`Iterator is not a functional interface`）

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-031 例 1〜2」（直す前のコードで失敗することを確かめた）。

1. **キャスト**：`Object o = (Runnable) () -> System.out.println("run");` の後、`((Runnable) o).run()` は `run` を表示し、`o instanceof Comparator` は `false`
2. **`Iterable`**：`Iterable<Integer> it = () -> List.of(1, 2, 3).iterator();` を拡張 `for` で足すと 6。ステップ実行は、自作の `Iterable`（[ADR-021](ADR-021-user-iterables.md)）と同じく、`iterator()`・`hasNext()`・`next()` の所に止まる

## 決定

- 静的な検査が、ラムダ式・メソッド参照のノードに、入れる先のインターフェースの名前の印（`fnType`）を付ける。評価器は、`instanceof` とキャストでこの印を見る（上のインターフェースも当てはまる）
- `negate()`・`andThen(…)` などの結果は、もとの値と同じ型とする。`Comparator.comparing(…)` などの結果は `Comparator`
- 画面での見え方は変えない（`ƒ (p, q) -> p - q` のまま）

## 確かめ方

- `tests/cases/lambda_cast_iterable.java`・`lambda_value_types.java` を、出力と変数の状態の変化で本物と比べる。誤りは `tests/compile-errors/` の `lambda_cast_*`・`lambda_to_object`・`iterable_lambda_return`・`iterator_lambda`・`closeable_lambda_exception`
