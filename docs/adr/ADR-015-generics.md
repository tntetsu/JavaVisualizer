# ADR-015: 自作の総称クラス・総称メソッド — 型引数が何に決まったかを見せる（呼び出しの名前に型引数、変数は実際の型）

- ステータス: 採用（2026-12-05、田中さん「CppVisualizer と同様に、台帳に基づいて進めてください」）
- 日付: 2026-12-05
- 台帳: XR-024（GoVisualizer の ADR-007 の決定 7 から回ってきた項目）

## 背景

これまでは、型引数を読むだけだった（`ArrayList<Integer>`。ADR-007）。自分で書く総称クラス（`class Box<T>`）・総称メソッド（`static <T> …`）は、
構文の段階で「ジェネリクスのクラス・メソッドはまだ対応していません」と止めていた。

GoVisualizer がジェネリクスの見せ方を決めた（Go の ADR-007、案 A：呼び出しの名前に型引数、変数は実際の型）。CppVisualizer も同じ見せ方でテンプレートを動かした（Cpp の ADR-018）。
同じ考え方を Java の書き方で動かす。

初学者がつまずくのは、**同じメソッドが呼び出しごとに違う型で動く**こと、**型引数を書かなくても引数から決まる**（推論）こと、
**`T` の値には `>` や `length()` が使えない**（使えるのは境界の型と `Object` のメソッドだけ）こと。画面で見せたいのは「この呼び出しでは `T` が何に決まったか」。

分かっていたこと：

- `@lezer/java` は、型パラメータ（`TypeParameters`・`TypeBound`）と、呼び出しの型引数（`Main.<Integer>max(…)` の `TypeArguments`）を読む。
  ただし `static <T extends Comparable<T>> T max` の `>>` をシフト演算子と読むので、`splitGenericClosers` で直す（ADR-007 と同じ直し方）
- 画面は変えずに見せられる：呼び出しの名前はフレームの名前（`frame.name`）、変数の型はエンジンがフレームに持たせる表（`frame.varTypes`）、
  値の見出しは言語プロファイルの `valueModel`。どれもこのリポジトリの中で作る
- 本物：Java は型消去で、実行時の値は型引数を持たない。JDI のフレームの名前はメソッドの名前だけ（`max`・コンストラクタは `Box`）。
  javac のエラー：`bad operand types for binary operator '>'`、`method max in class Main cannot be applied to given types;`（推論が決まらない・境界を満たさない）、
  `incompatible types: int cannot be converted to T`、`incompatible types: cannot infer type arguments for Box<>`、`wrong number of type arguments; required 2`、
  `type argument Object is not within bounds of type-variable T`、`generic array creation`、`non-static type variable T cannot be referenced from a static context`

## 決定

1. **見せ方**（GoVisualizer の ADR-007 の案 A と同じ。台帳 XR-024）：
   - 総称メソッドの呼び出しの名前に、推論したものも含めて決まった型引数を、Java の書き方（型引数はメソッドの名前の前）で付ける：`<Integer>max`・`<String, Double>pairOf`。
     Go の ADR-007 の表に書いた「Java：`<Integer>max(3, 5)`」の形。台帳には `max<Integer>` の案もあったが、Java で型引数を書くときの順（`Main.<Integer>max(3, 5)`）に合わせた
   - 変数は実際の型で書く（`Integer a`。型パラメータの名前 `T` では書かない）
   - 総称クラスの値の見出しは、作ったときの型引数つき（`Box<String>{…}`・`Pair<String, Integer>{…}`）。コンストラクタのフレームの名前も `Box<String>`。
     総称クラスのメソッドのフレームの名前は、ほかのクラスと同じくメソッドの名前だけ（`set`）で、`this` の型が `Box<String>`
   - 総称メソッドの中から総称メソッドを呼ぶ・総称のものを作るときも、呼んだ側で決まっている型で置き換える（`maxOf` の中の `max(best, x)` は `<Integer>max`）
2. **範囲**（CppVisualizer の XR-025 と同じく「メソッド＋クラス」）：
   - 総称クラス（型パラメータ 1 つ以上。`static` の入れ子のクラスも）と、そのフィールド・コンストラクタ・メソッド。総称メソッド（`static` もインスタンスのものも。総称クラスの中の総称メソッドも）
   - 境界は 1 つ（`T extends Comparable<T>`・`T extends Animal`）。`T` の値で使えるのは、境界の型のメソッドと `Object` のメソッド（`equals`・`hashCode`・`toString`）
   - 型引数の決め方：書いたもの（`Main.<Integer>max(7, 2)`・`new Box<String>(…)`）、`<>` は代入先の型、代入先から決まらなければ渡した値の型
     （`var c = new Box<>(10)` は `Box<Integer>`）。総称メソッドは渡した値の型から（照らし合わせる形は `T`・`T[]`・`List<T>`・`Box<T>` などの型引数）。
     引数から決まらない型パラメータは、渡したラムダ式の本体の型から（`box.map(s -> s.length())` の `R` は `Integer`）
   - 型パラメータの配列は、本物と同じく `(T[]) new Object[n]` で作る（`new T[n]` はコンパイルエラー）
   - 「まだ対応していません」で止めるもの：総称のインターフェース・enum、総称のコンストラクタ（`<U> Box(U x)`）、複数の境界（`T extends A & B`）、
     総称クラスの継承（`class IntBox extends Box<Integer>`）、ワイルドカード（`?`。前から）、`new <T>Box()`
3. **動かし方**（エンジンの中。利用者からは見えない）：実行の意味は本物と同じく型消去（実行時の値は型引数を持たず、メソッドを選ぶときの引数の型は消去した型
   ＝ `T` は `Object`、`T extends Comparable<T>` は `Comparable`）。静的な検査（`check.js`）は、メソッド・クラスごとに型パラメータの表（`tvars`）を置いて `T` を型として扱い、
   呼び出しごとに型引数を決めて（`instMethod`・`unify`・`resolveVar`）、呼び出しの式に印（`typeArgMap`）を付ける。`new` の式には型（`objType`）を付ける。
   評価器（`interpreter.js`）は、印と受け手のオブジェクトの型から、フレームに型パラメータ → 実際の型の表を置き、変数の型と名前に使う（`genericFrame`・`callInfo`）。
   型の置き換えの道具は `generics.js`
4. **エラー**：英語は javac の最初の `error:` の文面と行（`tests/compile-errors/generic_*.java` の 18 種で比べる）。
   日本語は初学者向けの説明（「メソッド max の型パラメータ T が 1 つに決まりません（Integer と String。T は Comparable<T> の条件を満たす 1 つの型です）」）
5. **比べ方**：本物の `java`（出力）と JDI（変数の値の変化の列）で、今と同じく比べる（`tests/cases/generics.java`・`samples/34_generics.java`）。
   JDI のフレームの名前はメソッドの名前だけなので、比べるときはこちらのフレームの名前から型引数を外す（`tests/tools/state-changes.js`）。
   入れ子のクラスの値は前と同じく `Main$Box{…}` と書く（型引数は書かない。JDI と同じ）

## 利用者に見える例（tests/adr-examples.test.js の ADR-015 例 1〜5）

```java
static class Box<T> { T value; Box(T value) {…} T get() {…} void set(T v) {…} <R> Box<R> map(Function<T, R> f) {…} }
static <T extends Comparable<T>> T max(T a, T b) { if (a.compareTo(b) >= 0) return a; return b; }

int x = max(3, 5);                     // 例 1：コールスタックは <Integer>max、変数は Integer a = 3・Integer b = 5
String s = max("cat", "dog");          //       <String>max、String a・String b
Box<String> box = new Box<>("Java");   // 例 2：値は Box<String>{value: "Java"}、コンストラクタのフレームは Box<String>
box.set("Go");                         //       set のフレームは this が Box<String>、v が String
Integer y = Main.<Integer>max(7, 2);   // 例 3：<Integer>max（型引数を書いた呼び出し）
double d = max3(1.5, 4.0, 2.5);        //       <Double>max3 の中の max(max(a, b), c) も <Double>max
Box<Integer> n = new Box<>("abc").map(s -> s.length());   // <Integer>map（R はラムダ式の本体の型から）

static <T> T bigger(T a, T b) { if (a > b) … }   // 例 4：コンパイルエラー「「>」で比べられるのは数どうしだけです（T と T）」
                                                   //       （英語：bad operand types for binary operator '>'）
max(3, "a");                           // 例 5：コンパイルエラー「メソッド max の型パラメータ T が 1 つに決まりません（Integer と String。…）」
                                       //       （英語：method max in class Main cannot be applied to given types;）
```

## 本物と違う所（簡略にしたもの）

- 型パラメータが 1 つに決まらず、境界がないとき（`<T> T pick(T a, T b)` に `3` と `"a"`）、本物は共通の上の型（`Object & Serializable & Comparable<…>`）にする。
  ここでは `Object` と見せ、戻り値の型は調べない（誤ってエラーにしないため）
- 引数からもラムダ式からも決まらない型パラメータ（`<T> List<T> empty()`）は、本物は代入先の型から決める。ここでは境界の型か `Object` と見せ、戻り値の型は調べない
- メソッド参照（`Main::max`）から総称メソッドを呼んだときは、型引数の印がないので、名前は `max`、変数の型は `T` のまま見せる

## 影響

- `parse.js`（型パラメータ・呼び出しの型引数・`>>` の直し）、`check.js`（型パラメータの表・推論・境界・`new`）、`interpreter.js`（消去した型でメソッドを選ぶ・フレームの表・値の型）、
  `generics.js`（新しい）、`lang/java.js`（値の見出し）を直した。画面（JSVisualizer の作業ブランチ）は変えていない
- マニュアル（日本語・英語）・README（日本語・英語）の「使える範囲」「まだ使えないもの」を直し、サンプル `34_generics` を足した（31 本）
- 比べて見つけたこと：なし（出力・変数の状態の変化の列とも、最初から本物と同じだった。コンパイルエラーは 18 種のうち 1 つ（`compareTo` の引数の型違いの文面 `Comparable<T#2>`）を直した）
