# ADR-036: メソッドの中のクラスと、`new ArrayList<>() {{ add(1); }}`

- ステータス: 採用（2026-12-29、田中さん「メソッドの中のクラスと ArrayList を継ぐ匿名クラスも続けて進めてください」。範囲はこの ADR で決めた）
- 日付: 2026-12-29
- 台帳: XR-075（開発に使っていない題材でよく止まった未対応のうち、Java の分の続き）

## 背景

[ADR-028](ADR-028-anonymous-classes.md)（匿名クラス）と [ADR-035](ADR-035-initializer-blocks-and-static-import.md)（初期化ブロック）で「まだ扱わないもの」に残した 2 つを扱う。`main` の中に小さい `record` や `class` を書いてすぐ使う形、`{{ … }}` でリストやマップの中身を並べる形は、どちらも開発でときどき使う。

確かめる中で、元からの誤りが見つかった。**自作の `Comparable` の配列を `Arrays.sort(配列)` しても、エラーなしで並ばなかった**（下の例 5）。`null` の混ざった配列の例外も出なかった。`double` の `NaN`・`-0.0` と、大きな `long` の順も本物とそろえた。`run()` を書かない `extends Thread`・`new Thread(…) { … }` が誤りになるのも直した。

### 本物（OpenJDK 21）で確かめたこと

- メソッドの中のクラスの名前が見えるのは、宣言から、囲む `{ }` の終わりまで。`getClass().getName()` は `Main$1Item`、`getSimpleName()` は `Item`
- `class` は外側の変数（後から値を変えないもの）と、外側の `this` を使える。`record`・`enum`・`interface` は使えない
- `new ArrayList<>() {{ … }}` の物のクラスは `Main$1`（`getClass() == ArrayList.class` は `false`）だが、`equals`・`println` はふつうのリストと同じ
- `{{ … }}` の中の名前だけの `add(1)` は、外側のクラスに同じ名前のメソッドがあっても、作っているリストの `add`

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-036 例 1〜5」（直す前のコードで失敗することを確かめた）。

1. **メソッドの中のクラス**：`static int total(int[] xs, int rate)` の中に `class Item { final int price; … int tax() { return price * rate / 100; } }` と書いて使える。`tax()` の呼び出しの箱には、`this` と、外側の変数 `rate` が見える。クラスの宣言の行には止まらない
2. **`main` の中の `record`**：`record Score(String name, int pt) { }` を書いて、ストリームの `map(s -> new Score(s, s.length()))` に使える。`record` の中で外側の変数を使うと、その行のコンパイルエラー
3. **宣言した `{ }` の外で使う**と、その行のコンパイルエラー（`cannot find symbol`）。日本語の説明は「宣言した { } の中だけで使えます」
4. **`{{ … }}`**：`List<Integer> xs = new ArrayList<>() {{ add(1); add(2); }};` が動き、「人」のステップは `add(1);`・`add(2);` に 1 つずつ止まる。呼び出しの箱 `Main$1` の `this` に、入れた要素が増えていく。できた `xs` は、ふつうの `ArrayList<Integer>` と同じに見える
5. **`Arrays.sort`**：`P[] ps = { new P(5), new P(4) }; Arrays.sort(ps);` は `P` の `compareTo` を呼んで `[P4, P5]` にする（前は `[P5, P4]` のまま）

## 決定

- メソッドの中のクラスは、入れ子のクラスと同じに見せる（見出しは `Item`。外側の変数は、匿名クラスと同じく、それを使うメソッドの変数として見せる）。宣言そのものは実行する命令がないので、止まる場所にもイベントにもしない
- `{{ … }}` の物は、ふつうの `ArrayList`・`HashMap` などとして見せる（図・表の見え方を変えない）。違いが分かるのは `getClass()` だけ
- `{{ … }}` で扱うのは、`java.util` のリスト・キュー・マップ・集合をもとにし、本体が初期化ブロックだけのもの。メソッドの書き換え・フィールドのあるものは「まだ対応していません」と知らせる

## まだ扱わないもの

- コレクションのメソッドを書き換える匿名クラス（`LinkedHashMap` の `removeEldestEntry` など）と、`class MyList extends ArrayList<…>`
- 同じ名前のメソッドの中のクラスが 2 つ以上あるプログラム（`f()` と `g()` の両方に `class Node`）、メソッドの中のクラスの中のクラス、匿名クラスの中のクラス、`static` でない内部クラス
- `{{ … }}` の中に書いた匿名クラスから、外側のコレクションのメソッドを名前だけで呼ぶ形
- `BigInteger`・`LocalDate`（次に扱う）
