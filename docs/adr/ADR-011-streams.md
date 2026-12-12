# ADR-011: ストリーム（java.util.stream）と Optional

- ステータス: 採用（Phase 5）
- 日付: 2026-11-26

## 背景

ストリーム（`list.stream().filter(…).map(…).collect(…)`）は、Java 8 以降の標準の書き方で、ラムダ式（ADR-010）とともに使われることが多い。

ストリームは**遅延評価**で、「全要素を filter してから、全要素を map する」のではなく、要素ごとに filter → map → forEach と縦に進む。初学者には分かりにくいところなので、ステップ実行でこの順序をそのまま見せたい。

## 利用者に見える例

テストは `tests/cases/streams_basic.java`（本物の Java と出力・変数の状態の変化を比べる）、`tests/compile-errors/stream_*.java`（6 種）、`tests/adr-examples.test.js`（ADR-011 例）。サンプルは `samples/33_streams.java`。

```java
List<String> words = List.of("banana", "kiwi", "fig");
words.stream()
    .filter(w -> w.length() > 3)          // 8 行目
    .map(w -> w.toUpperCase())            // 9 行目
    .forEach(w -> System.out.println(w)); // 10 行目
Optional<String> first = words.stream().filter(w -> w.startsWith("k")).findFirst();
System.out.println(first + " " + words.stream().count());   // Optional[kiwi] 3
```

- 「人」のステップで進むと、ラムダ式に入る行は 8 → 9 → 10（banana）、8 → 9 → 10（kiwi）、8（fig は filter で落ちる）の順になる（本物の Java と同じ順序）
- 変数のビューで、`first` は `Optional[kiwi]` に近い形（`Optional[value: "kiwi"]`）で表示される
- `int c = xs.stream().count();` は、コンパイルエラー（`count()` は `long`。`possible lossy conversion from long to int`）
- `List<Integer> ys = xs.stream().map(x -> x * 2);` は、コンパイルエラー「ストリームは List<Integer> の変数に入れられません（リストにするには collect(Collectors.toList()) か toList() を使います）」（`no instance(s) of type variable(s) R exist so that Stream<R> conforms to List<Integer>`）

## 決定

| Java | 表現 |
|---|---|
| `Stream`・`IntStream`・`DoubleStream` | `{ __type__: 'JStream', kind }`＋要素を順に出す関数（列挙されない印。JS のジェネレーター）。画面では型の名前（`Stream`）だけを見せる |
| `Optional`・`OptionalInt`・`OptionalDouble` | `{ __type__: 'JOptional', kind, present, value }`。画面では `Optional[…]`・`Optional.empty` |
| `Collectors.toList()` など | `{ __type__: 'JCollector', kind, args }` |

- **遅延評価**：中間の操作（`filter`・`map`・`peek` など）はジェネレーターをつなぐだけで、終端の操作（`forEach`・`collect` など）が要素を 1 つずつ引き出す。`sorted` は上流の要素をすべて集めてから並べ、`limit`・`findFirst`・`anyMatch` は要るだけ引き出して止まる。どれも本物と同じ順序でラムダ式が呼ばれる（`peek` で確かめた）。ラムダ式の呼び出しは、終端の操作の呼び出しの中に、要素ごとに並ぶ（ADR-010 の `LambdaCall`）
- **一度だけ**：使ったストリームをもう一度使うと `IllegalStateException: stream has already been operated upon or closed`（本物と同じ）
- **型**：`list.stream()` は `Stream<E>`、`map(x -> …)` の結果は、ラムダ式の本体の型（メソッド参照なら呼ぶメソッドの戻り値の型）から `Stream<R>` にする。分からないときは型引数なしの `Stream`（検査を見送る）。`collect(Collectors.groupingBy(s -> …))` の `s` の型を決めるため、メソッドの呼び出しの検査では、受け手の型を引数より先に求めるようにした。`Collectors.xxx()` の型は「集めた結果の型」として持ち、`collect` の戻り値にする（`groupingBy(f)` は `Map<K, List<T>>`、`groupingBy(f, counting())` は `Map<K, Long>`）
- **数**：`count()` は `long`、`IntStream.sum()` は `int`（あふれる）、`average()` は `OptionalDouble`。`DoubleStream.sum()`・`average()` は、本物と同じく誤差を補正しながら足す（`0.1 + 0.2 + 0.3` は `0.6`。単純に足すと `0.6000000000000001`）
- **集め方**：`toList`・`toSet`（`HashSet`。順序は ADR-009）・`joining`・`counting`・`summingInt`・`averagingInt`・`groupingBy`（`HashMap`）・`partitioningBy`（`{false=…, true=…}`）・`toMap`（キーが重なると `IllegalStateException: Duplicate key …`）
- 足したもの：
  - 作る：`list.stream()`・`set.stream()`・`Arrays.stream(配列)`（`int[]` は `IntStream`）・`Stream.of`・`Stream.iterate`・`IntStream.range`・`rangeClosed`・`of`・`iterate`
  - 中間：`filter`・`map`・`mapToInt`・`mapToDouble`・`mapToObj`・`boxed`・`asDoubleStream`・`peek`・`distinct`・`sorted`・`limit`・`skip`
  - 終端：`forEach`・`collect`・`toList`・`toArray`・`count`・`sum`・`average`・`max`・`min`・`reduce`・`anyMatch`・`allMatch`・`noneMatch`・`findFirst`
  - `Optional`：`get`・`getAsInt`・`getAsDouble`・`orElse`・`orElseGet`・`orElseThrow`・`isPresent`・`isEmpty`・`ifPresent`
  - `Integer.max`・`Integer.min`（`reduce(Integer::max)` で使う）
- ストリームの型は `java.util.stream`、`Optional` は `java.util` なので、`import` が要る

**本物と違う点**：並列のストリーム（`parallelStream`）、`flatMap`（2026-12-12 の追記で足した）、`Collectors` の残りのメソッド、`String.chars()` には対応していない（「まだ対応していないメソッドかもしれません」）。`println` したときのストリームの文字列（`java.util.stream.ReferencePipeline$Head@…`）の数は本物と違う。

## 確かめたこと

- 本物の Java と、出力（`tests/cases/streams_basic.java` の 39 行、`samples/33_streams.java`）と、変数の状態の変化の列が一致。遅延評価の順序（`peek`・`limit`・`sorted`）、`groupingBy` の `HashMap` の順序、`Optional` の表示、`DoubleStream` の合計の誤差も一致
- コンパイルエラー 6 種の行と `javac` の文面が一致

## 追記（2026-12-12、採用：田中さんが案のとおりに決めた）：`flatMap`

### 背景

`flatMap` は、入れ子のリストを平らにする（`List<List<Integer>>` → `List<Integer>`）・1 行を単語に分ける、などで開発でよく使い、ストリームの授業でも出る。いまは「まだ対応していないメソッドかもしれません」で止まる（比較表で Java が ✗）。

あわせて、前からの不具合を直す：`List.of(List.of(1, 2), List.of(3), List.of())` の型が `List<Object>` になり、`List<List<Integer>>` の変数に入れるとコンパイルエラーで止まる（本物は通る。要素の型がそろわないとき、空の `List.of()` は代入先から型が決まる）。

### 利用者に見える例（本物の Java で確かめた）

```java
List<List<Integer>> nested = List.of(List.of(1, 2), List.of(3), List.of());
List<Integer> flat = nested.stream().flatMap(xs -> xs.stream()).collect(Collectors.toList());
System.out.println(flat);                                    // [1, 2, 3]
List<String> lines = List.of("a b", "c");
System.out.println(lines.stream().flatMap(s -> Arrays.stream(s.split(" "))).map(String::toUpperCase).toList());   // [A, B, C]
Stream.of(1, 2)
    .flatMap(x -> { System.out.println("outer " + x); return Stream.of(x, x * 10).peek(y -> System.out.println("inner " + y)); })
    .filter(y -> y > 1)
    .forEach(y -> System.out.println("got " + y));
// outer 1, inner 1, inner 10, got 10, outer 2, inner 2, got 2, inner 20, got 20（要素ごとに進む）
System.out.println(Stream.of(List.of(1, 2), List.of(3)).flatMap(List::stream).mapToInt(Integer::intValue).sum());   // 6
System.out.println(IntStream.range(1, 3).flatMap(i -> IntStream.range(0, i)).boxed().toList());                     // [0, 0, 1]
```

1. **順序**：`flatMap` は、外の要素 1 つごとにラムダ式を呼び、返したストリームの要素を 1 つずつ下流へ流してから、次の外の要素へ進む（本物と同じ。上の `outer`・`inner`・`got` の順）。`findFirst`・`limit` なら、要るだけ引き出して止まる
2. **ステップ実行**：ラムダ式の呼び出しは、ほかの中間の操作と同じく、外の要素ごとに `LambdaCall` として並ぶ（「人」のステップが各回に止まる）。中のストリームの要素の流れは、`peek`・`filter` などのラムダ式の呼び出しとして見える
3. **型**：`flatMap(x -> …)` の結果は、ラムダ式の本体の型 `Stream<R>` の `R` から `Stream<R>`（`List::stream` なら要素の型）。`IntStream.flatMap` は `IntStream`。ラムダ式がストリームでない値を返すと、javac と同じコンパイルエラー（`incompatible types: cannot infer type-variable(s) R`）

### 決定

- `Stream.flatMap`・`IntStream.flatMap`（`DoubleStream.flatMap` も同じ作り）を、今のジェネレーターのつなぎ方で足す（外のジェネレーターから 1 つ取り、ラムダ式を呼び、返ったストリームのジェネレーターを最後まで流す。返ったストリームは本物と同じく使い終わったものにする）。ラムダ式が `null` を返したら、本物と同じく空として扱う
- 静的な検査：ラムダ式の本体の型・メソッド参照の戻り値の型から `Stream<R>` を決める（`map` と同じ道）。ストリームでない型なら javac と同じ文面のエラー
- `List.of(…)`・`Set.of(…)` の型：要素の型がそろわないとき、空の `List.of()`・`Set.of()` は、ほかの要素の型に合わせる（`List.of(List.of(1, 2), List.of())` は `List<List<Integer>>`）
- まだ扱わないもの：`mapMulti`・`flatMapToInt`・`flatMapToObj`（`flatMapToInt` は開発でときどき使うので、要るなら同じ作りで足せる）

### 確かめ方

- 上の例を `tests/adr-examples.test.js` に「ADR-011 追記 例」として足した（直す前のコードで 3 つとも失敗を確かめた）
- 実装で足したもの：`List::stream`・`Collection::stream`・`List::size` などの、型の名前のメソッド参照（受け手は 1 つ目の引数。前は `invalid method reference` で止まっていた）。`Stream.of(x, x * 10)` のように `Integer` と `int` の混ざった要素を `Stream<Integer>` にする（前は `Stream<Object>`）
- 本物と比べる：`tests/cases/streams_flatmap.java`（順序を `peek` で見るもの・`findFirst` で止まるもの・`IntStream`・`null` を返すもの）の出力と変数の状態の変化が本物と一致。`tests/compile-errors/flatmap_not_stream.java`・`intstream_flatmap_not_stream.java`
- 比較表の flatMap が ○ になったことを、引継ぎに書く（台帳への書き足しは田中さん）
