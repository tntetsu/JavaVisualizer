# ADR-026: ワイルドカードの型引数（`List<? extends Number>`・`List<?>`・`List<? super Integer>`）

- ステータス: 採用（2026-12-12、田中さん「この案のとおり実装してください」。★1・★2 とも案 a）
- 日付: 2026-12-12
- 台帳: なし（2026-12-12 の田中さんの依頼の 3「比較表で Java が ✗ か △ の残り」）

## 背景

[ADR-015](ADR-015-generics.md)・[ADR-025](ADR-025-generic-interfaces.md) で自作の総称クラス・総称のインターフェースを足したが、ワイルドカード（`?`）の型引数は「まだ対応していません」（`wildcard type arguments (?) are not supported yet`）で止めている。

`List<Integer>` は `List<Number>` に入れられない（総称の型は「不変」）。その代わりに `List<? extends Number>` と書く、というのは総称を学ぶときの山場で、開発でも `sum(List<? extends Number> xs)`・`printAll(List<?> xs)`・`Comparator<? super T>` のように、引数の型にふつうに書く（2026-12-12 の方針で、開発でよく使うものも扱う側に数える）。

また、いま `List<Number> xs = new ArrayList<Integer>();` は `cannot find symbol` という本物と違う文面で止まる（本物は `incompatible types: ArrayList<Integer> cannot be converted to List<Number>`）。ワイルドカードを足すなら、この「なぜ要るか」の誤りも本物と同じにしたい。

### 本物（OpenJDK 21）で確かめたこと

```java
static double sum(List<? extends Number> xs) {
    double s = 0;
    for (Number x : xs) s += x.doubleValue();
    return s;
}
static void printAll(List<?> xs) {
    for (Object x : xs) System.out.print(x + " ");
    System.out.println(xs.size());
}
static void addOnes(List<? super Integer> out, int n) {
    for (int i = 0; i < n; i++) out.add(1);
}
static <T extends Comparable<? super T>> T maxOf(List<? extends T> xs) { … }

System.out.println(sum(List.of(1, 2, 3)) + " " + sum(List.of(1.5, 2.5)));   // 6.0 4.0
printAll(List.of("x", "y"));                                                 // x y 2
List<Number> nums = new ArrayList<>();
addOnes(nums, 2);                                                            // [1, 1]
System.out.println(maxOf(List.of(1, 2, 3)) + " " + maxOf(List.of("b", "c", "a")));   // 3 c
```

javac の誤りの文面：

| 書いたもの | javac |
|---|---|
| `List<Number> xs = new ArrayList<Integer>();` | `incompatible types: ArrayList<Integer> cannot be converted to List<Number>` |
| `List<? extends Number> xs = …; xs.add(1);` | `no suitable method found for add(int)` |
| `List<?> xs = …; xs.add("a");` | `no suitable method found for add(String)` |
| `List<? super Integer> xs = …; Integer v = xs.get(0);` | `incompatible types: CAP#1 cannot be converted to Integer` |
| `List<? extends Number> xs = List.of("a");` | `incompatible types: inference variable E has incompatible bounds` |

`List<?>` にも `add(null)` はでき、`get` は `Object` として読める。

## 利用者に見える例

1. **動く**：上のプログラムが本物と同じ出力（`6.0 4.0`・`x y 2`・`[1, 1]`・`3 c`）。変数のビュー・コールスタックの変数の型は、書いたとおり `List<? extends Number> xs` と見せる（値の箱は今と同じ、作ったリスト）
2. **読み書きの決まり**：`? extends Number` のリストから読んだ値は `Number`、`?` と `? super Integer` のリストから読んだ値は `Object` として検査される。`? extends`・`?` のリストに `add` すると、javac と同じ文面のコンパイルエラー（`null` だけは入れられる）。`? super Integer` のリストには `Integer` を入れられる
3. **なぜ要るかの誤り**：`List<Number> xs = new ArrayList<Integer>();` は、javac と同じ `incompatible types: ArrayList<Integer> cannot be converted to List<Number>`。日本語の説明は「`List<Integer>` は `List<Number>` に入れられません（型引数が違う総称の型は、親子の関係になりません）。読むだけなら `List<? extends Number>` と書きます」

## 決定（案。★は田中さんに決めてもらう所）

- **書ける所**：変数・フィールド・引数・戻り値の型と、総称の型の境界（`T extends Comparable<? super T>`）。自作の総称クラス・総称のインターフェースと、組み込みのリスト・集合・マップ・関数型インターフェース（`Function<? super T, ? extends R>`）のどちらにも
- **実行**：ADR-015 と同じく型消去で、実行はいまと変わらない。違いは静的な検査と見せ方だけ
- **★1 検査の深さ**
  - **案 a（勧める）**：本物の決まりのうち、よく出会う所までを検査する。代入・引数の受け渡しで「`List<Integer>` は `List<? extends Number>` に入る、`List<Number>` に入らない」、読んだ値の型（`extends` は上限、`?`・`super` は `Object`）、書き込み（`extends`・`?` には `null` だけ、`super` には下限の型）。本物の「キャプチャ」（`CAP#1`）は、誤りの文面にだけ出す（上の表の 4 つ目）
  - 案 b：ワイルドカードを読めるようにするだけにし、`? extends X` を `X`、`?`・`? super X` を `Object` と同じに扱う。足す量は小さいが、`List<Integer>` を `List<Number>` に入れられてしまう（本物では誤り）・`? extends` に `add` できてしまうなど、授業で教えたい所が本物と違う
- **★2 `List<Number> xs = new ArrayList<Integer>()` の誤り（いまは `cannot find symbol`）**
  - **案 a（勧める）**：この ADR で一緒に直す（上の例 3）。型引数が違う総称の型どうしの代入の検査を、ワイルドカードの検査と同じ所で行うので、足す量は小さい
  - 案 b：別に直す
- **比べ方**：本物の `java`（出力）と JDI（変数の状態の変化の列）。ワイルドカードは型消去で実行に現れないので、変数の状態の比較は今の道具のままで合う見込み。誤りは `tests/compile-errors/wildcard_*.java` で javac の最初の `error:` の文面と比べる
- **まだ扱わないもの**：本物のキャプチャの推論の細部（ワイルドカードの型を総称メソッドで受け直す「キャプチャの助けのメソッド」の形など。よく出会う形は案 a で通るが、細部の誤りの文面は本物と違うことがある）、複数の境界（`T extends A & B`）

## 実装で分かったこと

- **`Number` 型がなかった**：ワイルドカードの例のほとんどが使う `Number` は、型として知られていなかった（`cannot find symbol`）。`Integer`・`Long`・`Double`・`Short`・`Byte` と数のプリミティブ型が入り（`char` は入らない）、`intValue()`・`longValue()`・`doubleValue()` などを呼べる型として足した。`instanceof Number` も
- **キャプチャ**：静的な検査は、式の型を求めるたびに、一番外の型引数のワイルドカードを `CAP#n`（上限・下限つき）に置き換える。代入の左辺は置き換えない（宣言した型に入れる）。`var` の型は置き換えを戻した型（`var w = ro.get(0);` は `Number`）。評価器への印は置き換えを戻す。誤りの文面の `CAP#n` は、文面の中で出てきた順に 1 から振り直す（javac と同じ）。日本語の説明では `CAP#1（? extends Number）` と元のワイルドカードを書き添える
- **ついでに本物とそろえたもの**：
  - `addAll` は前から引数の型を調べていなかった（`List<Integer>` に `List.of("a")` を足せた）。引数が `Collection<? extends E>` に入るかを調べ、文面は javac と同じ（`List` は `no suitable method found for addAll(…)`、`Set` などは `method addAll in interface Set<E#1> cannot be applied to given types;`。`HashSet` は `AbstractCollection`、`PriorityQueue` は `AbstractQueue` の文面）
  - `List<Integer> xs = List.of("a");` は `inference variable E has incompatible bounds`（前は `List<String> cannot be converted to List<Integer>`）
  - `? extends` のリストの `set` は `method set in interface List<E> cannot be applied to given types;`

## 確かめ方

- 上の例 1〜3 を `tests/adr-examples.test.js` に ADR-026 例として足す（直す前のコードで失敗することを確かめる）
- `tests/cases/wildcards.java` に上のプログラム（と自作の総称クラス・`Function<? super T, ? extends R>`・`Map<String, ? extends Number>` のワイルドカード）を置き、出力と変数の状態の変化を本物と比べる（どちらも一致）。`tests/compile-errors/wildcard_*.java` などに上の表の誤り（と `addAll`・`List.of`・`Number`）を足した
- README 日英・マニュアル日英の「まだ使えないもの」から「ワイルドカード（`?`）」を外す
