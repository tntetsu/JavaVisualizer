# ADR-029: `@Override`・二重定義の検査と `getClass()`

- ステータス: 採用（2026-12-29、田中さん「@Override の検査と getClass() を先に進めてください」）
- 日付: 2026-12-29
- 台帳: なし（ADR-028 の作業で見つけた、元からの抜け）

## 背景

- `@Override` は読み飛ばしていた。メソッド名のつづりや引数の型を間違えても（`tostring()`・`equals(Point o)`）、エラーにならずに動き、書き換えたつもりのメソッドが呼ばれなかった。本物の Java では、`@Override` はこの間違いを見つけるために書く
- 同じ名前・同じ引数の型のメソッドを 2 つ書いても、エラーにならなかった
- `getClass()` は「ありません」のエラーになった。`equals` の決まった書き方（`getClass() != o.getClass()`）と、オブジェクトの実際の型を確かめる `obj.getClass().getSimpleName()` は、授業でも開発でもよく使う

### 本物（OpenJDK 21）で確かめたこと

| 書いたもの | javac |
|---|---|
| 上に同じ名前・同じ引数の型のメソッドがないのに `@Override` | `method does not override or implement a method from a supertype`（行は `@Override` の行） |
| `static` のメソッドに `@Override` | `static methods cannot be annotated with @Override` |
| フィールド・コンストラクタ・クラスに `@Override` | `annotation interface not applicable to this kind of declaration` |
| 同じ引数の型のメソッド・コンストラクタを 2 つ | `method m(int) is already defined in class C`・`constructor C(int) is already defined in class C` |
| 同じ名前のフィールドを 2 つ | `variable x is already defined in class C` |
| 型引数だけが違う引数（`List<String>` と `List<Integer>`） | `name clash: … have the same erasure` |

- 二重定義の誤りは、どのクラスの本体の誤りよりも先に出る
- `getClass()` の型は `Class<? extends 式の型>`。`getClass()` の値は、同じクラスなら同じ物なので `==` で比べられる
- `println` では `class Main$Dog`。配列は `class [I`、匿名クラスの `getSimpleName()` は空文字列

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-029 例 1〜4」（直す前のコードで失敗することを確かめた）。

1. **つづりの間違い**：`@Override public String tostring() { … }` は、`@Override` の行のコンパイルエラーになる（「…同じ名前・同じ引数の型のメソッドが、上のクラスやインターフェースにありません」）。`toString` なら動く
2. **引数の型の間違い**：`@Override public boolean equals(Point o)` もエラーになる（`equals(Object o)` と書く）
3. **同じメソッドを 2 つ**：`int sum(int a, int b)` と `double sum(int x, int y)` を同じクラスに書くと、2 つ目の行のコンパイルエラーになる
4. **`getClass()` の見え方**：`Class<?> c = d.getClass();`（`d` は `Dog`）の後、変数 `c` は `class Main$Dog` と表示される（`println(c)` と同じ文字列。中身は出ない）。`d.getClass().getSimpleName()` は `Dog`、`a.getClass() == d.getClass()` は、`a` が `Animal` なら `false`

## 決定

- **検査**は `check.js` に置く。二重定義（`checkDuplicates`）は、本体を調べる前に全部のクラスで行う。`@Override`（`checkOverrideMark`）は、そのメソッドを調べる直前に行う
- 上のクラス・インターフェースが組み込みのときは、書き換えられるメソッドの表（`OVERRIDABLE`）と、抽象メソッドの表（`builtinAbstracts`）で決める。引数の型を持っていない既定のメソッド（`Iterable.forEach` など）は、名前だけを見て通す（正しいものを誤りにしないほうを選ぶ）
- **`getClass()` の値**は、クラスごとに 1 つの組み込みの物（`Random` と同じ仲間）にする。画面では `class Main$Dog` の 1 語で、箱の中身は見せない。インタープリター単体の JSON では `{"type": "builtin", "name": "Class", "class": "Main$Dog"}`
- **使えるメソッド**：`getName()`・`getSimpleName()`・`toString()`・`equals`・`hashCode`
- **まだ扱わないもの**：クラスリテラル（`Dog.class`）・`isInstance()`（[ADR-030](ADR-030-class-literals-and-objects.md) で扱うようにした）、`getSuperclass()` などのリフレクション。`List.of(…)`・`keySet()`・ラムダ式などの `getClass()`（本物では内部のクラスで、作り方や大きさで名前が変わる）は、違う名前を出さずに「まだ対応していません」と知らせる

## 一緒に直したもの

同じ所を通るので、元からの次の誤りも直した。

- 自作のクラスの中で、`hashCode()`・`getMessage()`（自作の例外）など、`Object`・`Throwable` から継いだメソッドを受け手なしで呼ぶとエラーになった
- `toString()` の中の `super.toString()` が、上に自作の `toString()` がないと自分を呼び続けて `StackOverflowError` になった
- `hashCode()` だけを書き換えたクラスの `println` が、書き換えた値を使わなかった（本物は `Main$P@1f`）
- `implements Comparable<C>` に `compareTo(Object o)` だけを書いたものを通していた
- 例外を 2 段に継いだとき（`Loud` → `MyError` → `Exception`）、`super(m)` の直後に、外側のコンストラクタの `this` に入ったメッセージが古いまま（`null`）見えた

## 確かめ方

- `tests/cases/get_class.java`・`override_marks.java`（正しい `@Override` がどれも通ること）・`inherited_object_methods.java` を、出力と変数の状態の変化で本物と比べる
- `tests/compile-errors/` の `override_*`・`duplicate_*`・`getclass_*`・`anon_override_typo`・`anon_duplicate_method`・`comparable_object_arg` を javac と比べる
