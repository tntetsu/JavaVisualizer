# ADR-025: 総称のインターフェース（interface Box<T>）と、総称クラスの継承

- ステータス: 採用（2026-12-12、田中さん「この案のとおり実装してください」。★1 は案 a）
- 日付: 2026-12-12
- 台帳: なし（2026-12-12 の田中さんの依頼の 3「比較表で Java が ✗ か △ の残り」）

## 背景

[ADR-015](ADR-015-generics.md) で自作の総称クラス・総称メソッドを足したが、総称のインターフェース（`interface Box<T>`）と総称クラスの継承（`class IntBox extends Box<Integer>`）は「まだ対応していません」で止めた。いまは `generic interfaces are not supported yet`・`inheriting from a generic class is not supported yet` で止まる。

自作の関数型インターフェース（`interface Transformer<A, B> { B apply(A a); }`）・`Comparable<T>` に似た自作のインターフェース・「型ごとに実装を差し替える」形は、授業のインターフェースの章でも、開発でもよく書く（2026-12-12 の方針で、開発でよく使うものも扱う側に数える）。

### 本物（OpenJDK 21）で確かめたこと

```java
interface Box<T> {
    T get();
    default boolean isEmpty() { return get() == null; }
}
interface Transformer<A, B> { B apply(A a); }
static class IntBox implements Box<Integer> {
    int v;
    IntBox(int v) { this.v = v; }
    public Integer get() { return v; }
}
static class Holder<T> implements Box<T> {
    T x;
    Holder(T x) { this.x = x; }
    public T get() { return x; }
}
static <A, B> List<B> mapAll(List<A> xs, Transformer<A, B> f) { … }

Box<Integer> b = new IntBox(3);
int n = b.get() + 1;                                  // 4（get() は Integer）
Box<String> h = new Holder<>("hi");
System.out.println(n + " " + h.get().length() + " " + h.isEmpty());   // 4 2 false
Transformer<String, Integer> len = s -> s.length();
System.out.println(mapAll(List.of("a", "bb"), len));   // [1, 2]
Box<String> lam = () -> "x";                           // 自作の総称の関数型インターフェースにラムダ式
System.out.println(lam.get() + " " + lam.isEmpty());   // x false（ラムダ式の値でも default メソッドが動く）
```

- `class IntBox implements Box<Integer> { public String get() … }` は、javac が `IntBox is not abstract and does not override abstract method get() in Box`
- `class IntBox extends Box<Integer>`（総称クラスの継承）で、`get() * 2` は `Integer` として計算できる（`8 4`）

## 利用者に見える例

1. **動く**：上のプログラムが本物と同じ出力（`4 2 false`・`3`・`[1, 2]`・`x false`）。総称クラスの継承（`class Square extends Shape<Integer>`）では、親の `getSize()` を `Integer` として計算できる。`b.get() + 1` の `b.get()` は `Integer`、`h.get().length()` の `h.get()` は `String` として検査される
2. **見せ方は ADR-015 と同じ**：変数は宣言した型（`Box<Integer> b`・`Transformer<String,Integer> len`。型引数の `,` の後に空白を入れないのは、ほかの型と同じ）で、値の箱は作ったクラス（`IntBox{v: 3}`・`Holder<String>{x: "hi"}`）。`b.get()` の呼び出しのフレームは `get`（`this` は `IntBox`）。ラムダ式の値は今と同じ `ƒ s -> s.length()`
3. **誤り**：型引数と合わない実装（上の `String get()`）・`Box<Integer> b = new Holder<>("x")`・`len.apply(3)` は、javac と同じ文面のコンパイルエラー（`IntBox is not abstract and does not override abstract method get() in Box`・`incompatible types: cannot infer type arguments for Holder<>`・`method apply in interface Transformer<A,B> cannot be applied to given types;`）

## 決定（案。★は田中さんに決めてもらう所）

- **総称のインターフェース**：型パラメータ（境界 1 つまで。ADR-015 と同じ）を持つインターフェース、その抽象メソッド・`default` メソッド・`static` メソッド。`implements Box<Integer>`（決まった型）・`implements Box<T>`（総称クラスから型パラメータを渡す）・`interface A<T> extends B<T>`。自作の総称の関数型インターフェースへのラムダ式・メソッド参照
- **★1 総称クラスの継承（`class IntBox extends Box<Integer>`）も一緒に足すか**
  - **案 a（勧める）**：一緒に足す。型引数を親へ渡す仕組み（`Box<Integer>` の `T` を `Integer` に置き換える）は、インターフェースと同じものを使うので、足す量は小さい。開発でも授業（`extends ArrayList<String>` のような形は少ないが、自作の `Shape<T>` を継ぐ形）でも使う
  - 案 b：インターフェースだけにし、継承は別の ADR にする
- **動かし方**：ADR-015 と同じく、実行は型消去（実行時の値は型引数を持たない）。静的な検査が、親の型（`Box<Integer>`）の型引数で親のメソッドの型を置き換えて、呼び出し・実装・オーバーライドを調べる（`check.js` の `declaredSuperArgs`。ADR-021 で `Iterable<T>` のために足した道を、自作の総称のインターフェースに広げる）
- **比べ方**：本物の `java`（出力）と JDI（変数の状態の変化の列）。本物は、`Integer get()` で `T get()` を実装すると、コンパイラが「橋渡しのメソッド」（`Object get()`。利用者は書いていない）を足す。案では、そのフレームを比べから外す予定だったが、橋渡しのメソッドには行の情報がなく、行単位のステップ（JDI）が止まらないので、外さなくても比べは合った（`tests/tools/TraceStates.java` は変えていない）
- **まだ扱わないもの**：ワイルドカード（`?`。次の ADR）、複数の境界（`T extends A & B`）、総称のコンストラクタ、匿名クラス（`new Box<Integer>() { … }`。2026-12-29 に扱うようにした。[ADR-028](ADR-028-anonymous-classes.md)）

## 実装で分かったこと

- **ラムダ式の値の `default` メソッド**：前は、自作のインターフェースのラムダ式の値（`Plain p = x -> x * 2;`）で `default` メソッド（`p.g(5)`）を呼ぶと、ラムダ式の本体を呼んでいた（総称でなくても誤っていた）。いまは、静的な検査が付けた受け手の型（`recvType`）が自作のインターフェースで、そのメソッドに本体があれば、ラムダ式を `this` にしてインターフェースのメソッドを呼ぶ。`default` メソッドの中の `f(x)`（受け手を書かない抽象メソッドの呼び出し）は、`this` のラムダ式の本体を呼ぶ（`tests/cases/lambda_default_methods.java`）
- 型の置き換えは `generics.js` の `superTypeArgs`（クラス `cls` の値を、上のクラス・インターフェース `name` として見たときの型引数）と `superView`（`IntBox` → `Box<Integer>`）。静的な検査（呼び出し・実装の検査・ラムダ式の入れる先・総称メソッドの推論）と、評価器のフレームの名前（`genericFrame`）が同じものを使う

## 確かめ方

- 上の例 1〜3 を `tests/adr-examples.test.js` に ADR-025 例として足す（直す前のコードで失敗することを確かめる）
- `tests/cases/` に総称のインターフェース（実装 2 種・`default`・ラムダ式・総称メソッドの引数）と、★1 が案 a なら総称クラスの継承のプログラムを置き、出力と変数の状態の変化を本物と比べる。`tests/compile-errors/generic_*` に誤りの形を足す
- README 日英の「まだ使えないもの」から「総称のインターフェース」（と★1 が案 a なら「総称クラスの継承」）を外す
