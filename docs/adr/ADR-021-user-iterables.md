# ADR-021: 自分の型を反復可能にする（Iterable・Iterator を実装したクラス）

- ステータス: 採用（2026-12-12、田中さん「この案のとおり実装してください」）
- 日付: 2026-12-12
- 台帳: XR-048（自分の型を反復可能にする。イテレーターのプロトコルを Python・Java・C++・Rust でも動かす）

## 背景

`class Range implements Iterable<Integer>` に `iterator()` を書き、`Iterator<Integer>` を実装したクラスで `hasNext()`・`next()` を書いて、拡張 `for` で回す書き方は、入門の後半とデータ構造の授業の定番で、開発でもよく使う（自作の連結リスト・木を `for` で回す）。いまは `Iterable`・`Iterator` を `implements` に書くと `cannot find symbol` で止まる。JS（`Symbol.iterator`）・Go（関数での `range`）・Rust（`impl Iterator`。RsVisualizer ADR-036）では動く（台帳 XR-048）。

本物の Java の拡張 `for` は、裏で `iterator()` を 1 回、各回に `hasNext()` と `next()` を呼ぶ。本物のデバッガーで 1 行ずつ進めると、この 3 つのメソッドの中に入る。

## 利用者に見える例

```java
static class Range implements Iterable<Integer> {
    final int lo, hi;
    Range(int lo, int hi) { this.lo = lo; this.hi = hi; }
    public Iterator<Integer> iterator() { return new RangeIterator(lo, hi); }
}
static class RangeIterator implements Iterator<Integer> {
    int cur; final int hi;
    RangeIterator(int lo, int hi) { this.cur = lo; this.hi = hi; }
    public boolean hasNext() { return cur < hi; }
    public Integer next() { return cur++; }
}

int sum = 0;
for (int x : new Range(1, 4)) {       // iterator() を 1 回、各回に hasNext()・next() を呼ぶ
    sum += x;
}
System.out.println(sum);               // 6
Iterator<Integer> it = new Range(0, 2).iterator();
while (it.hasNext()) System.out.println(it.next());   // 0, 1
new Range(5, 7).forEach(x -> System.out.println(x));  // 5, 6
it.remove();                           // UnsupportedOperationException: remove（書いていなければ、本物の既定のメソッドと同じ）
```

1. **出力**：上のとおり、本物と同じ（`6`、`0`・`1`、`5`・`6`、`java.lang.UnsupportedOperationException: remove`）
2. **拡張 `for` のステップ実行**：「人」のステップは、はじめに `iterator()` に入り、各回に `hasNext()` に入って戻り、`next()` に入って戻ってから、ループ変数 `x` への代入（今の拡張 `for` と同じ所）に止まる。呼んだ所は `for` の `:` の右の式（`new Range(1, 4)`）で、コールツリーにも 3 つのメソッドが出る（本物のデバッガーと同じ。配列・`ArrayList` などの拡張 `for` は今のまま、中に入らない）
3. **メモリのビュー**：`it` はヒープの `RangeIterator{cur=…, hi=…}`（自分のクラスのインスタンスと同じ形）。`cur` が `next()` のたびに増えるのが見える。`ArrayList` などの `iterator()` の値は今のまま `Iterator` の 1 語
4. **コンパイルエラー**：`implements Iterable<Integer>` で `iterator()` を書かないと `Range is not abstract and does not override abstract method iterator() in Iterable`。`Iterator` で `next()` を書かないと同じ形（`… next() in Iterator`）。`for (String s : new Range(1, 4))` は `incompatible types: Integer cannot be converted to String`

## 決定

- `Iterable`（`java.lang`。`import` は要らない）と `Iterator`（`java.util`。今と同じく `import` が要る）を、組み込みのインターフェースとして足す（`Comparable`・`Runnable` と同じ形）。抽象メソッドは `iterator()`、`hasNext()`・`next()`。`Iterator` の `remove()` は既定のメソッド（`UnsupportedOperationException("remove")`）、`Iterable` の `forEach(…)` も既定のメソッド（`iterator()` を呼んで回す）
- 静的な検査：`Iterable<T>` を実装した型（と、その型の変数・`Iterable<T>` の変数）を拡張 `for` に使えるようにし、ループ変数の型を `T` として調べる。`Iterator<T>` を実装した型の `hasNext()`・`next()` の戻り値の型は、書いたメソッドの型を使う
- 評価器：拡張 `for` の値が自作のクラスのインスタンスなら、`iterator()`・`hasNext()`・`next()` を自作のメソッドとして呼ぶ（フレームを作る。本物と同じく、途中でオブジェクトを書き換えてもそのまま進む）。3 つの呼び出しは、それぞれ呼び出しのイベント（新しいノード型 `IteratorCall`。位置は `:` の右の式）として記録し、メソッドの呼び出しと同じく「人」のステップが入る・戻る所に止まる（ADR-020 の `ResourceClose` と同じ作り）。`next()` の値が `null` で、ループ変数が `int` なら、本物と同じ `NullPointerException`
- 自作の `Iterator` を実装した値の `hasNext()`・`next()`・`remove()` は、ふつうのメソッドの呼び出し。`Iterable` の変数に `ArrayList` なども入れられる（`Iterable<Integer> xs = list;` で拡張 `for` に使える）
- `implements Iterator`・`Comparator` は `import java.util.…;` が要る（`javac` と同じ `cannot find symbol`。前は `Comparator` を `import` なしで `implements` に書けていた）。自作のクラスの値を、実装したインターフェースの総称の型（`Iterator<Integer> it = new RangeIterator(…)`）に入れるときは、`implements` に書いた型引数と比べる
- **まだ扱わないもの**（匿名クラスは 2026-12-29 に扱うようにした。[ADR-028](ADR-028-anonymous-classes.md)）：匿名クラス（`return new Iterator<>() { … };`）・`static` でない内部クラス（どちらも今の「まだ対応していません」のまま。教科書の例はこれで書くことが多いので、入れ子の `static` なクラスで書く形をマニュアルに書く）、`Spliterator`・`stream()` を自作の `Iterable` から作ること

## 実装で分かったこと

- 本物の Java のデバッガー（JDI）は、拡張 `for` の裏の `iterator()`・`hasNext()`・`next()` に 1 行ずつ入る。3 つを自作のメソッドとして呼ぶ（フレームを作る）作りにしたら、変数の状態の変化の列は、何も足さずに本物と一致した
- JDI 側の道具（`tests/tools/TraceStates.java`）は、`Iterator` を実装したクラスの値をすべて `<Iterator>` と書いていた。JDK のクラスだけにした（自作のイテレーターは `Main$RangeIterator{cur=1, hi=4}`）
- `Arrays.asList` がまだないので、`null` を返すイテレーターのテストは `ArrayList` で書いた

## 確かめ方

- 本物の Java と、出力・例外と、変数の状態の変化の列（JDI）を比べる：`tests/cases/user_iterable.java`（上の例）・`user_iterable_list.java`（総称の連結リストを `Iterable` に、`break`・入れ子の拡張 `for`・`forEach` のメソッド参照・`iterator()` が `ArrayList` のイテレーターを返す形・`Iterable<Integer>` の引数・`instanceof`・`next()` の `NoSuchElementException`）・`uncaught_iterable_null.java`（`next()` の `null` を `int` に）
- コンパイルエラーの行と `javac` の文面を比べる：`tests/compile-errors/` の `iterable_no_iterator`・`iterator_no_next`・`iterator_no_hasnext`・`iterable_loop_var_type`・`foreach_not_iterable_class`・`iterable_assign_wrong_arg`・`iterator_no_import`（7 種）
- 上の例 1〜4 を `tests/adr-examples.test.js` に ADR-021 例として足した（直す前のコードで 4 つとも失敗することを確かめた）
- サンプルは足さない（既存のサンプル `14_binary_tree` などの題材は変えない）。マニュアル・README の使える範囲に `Iterable`・`Iterator` の実装を足す
