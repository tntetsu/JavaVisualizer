# ADR-030: クラスリテラル（`Dog.class`）と `java.util.Objects`

- ステータス: 採用（2026-12-29、田中さん「残りの抜けのクラスリテラルと Objects.hash を進めてください」）
- 日付: 2026-12-29
- 台帳: なし（ADR-029 で残した抜け）

## 背景

- `equals`・`hashCode` の決まった書き方では、`o.getClass() != Dog.class`、`Objects.equals(name, p.name)`、`Objects.hash(x, name)` を使う。[ADR-029](ADR-029-override-and-getclass.md) で `getClass()` を足したが、クラスリテラルは「まだ対応していません」、`Objects` は「型 Objects が見つかりません」で止まっていた
- `synchronized (Main.class)` は、`static` フィールドを守る決まった書き方で、開発でよく使う

### 本物（OpenJDK 21）で確かめたこと

- `new Dog().getClass() == Dog.class` は `true`（同じ物）
- `println` は、クラスなら `class Main$Dog`、インターフェースなら `interface Main$Shape`・`interface java.util.List`、プリミティブ型なら `int`、配列なら `class [I`
- `int.class` の型は `Class<Integer>`。`T.class` は `cannot select from a type variable`
- `synchronized (Main.class)` と `static synchronized` のメソッドは、同じ鍵を取り合う
- `Objects.hash(1)` は `32`（1 から始めて、要素ごとに 31 倍して足す）。`Objects.hash((Object) null)` は `31`

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-030 例 1〜3」（直す前のコードで失敗することを確かめた）。

1. **比べる**：`Animal a = new Dog();` のとき、`a.getClass() == Dog.class` は `true`、`a.getClass() == Animal.class` は `false`。変数 `Class<Dog> c = Dog.class;` は `class Main$Dog` と表示される
2. **`hashCode` の決まった書き方**：`return Objects.hash(x, name);`（`x` が 1、`name` が `"a"`）は、本物と同じ `1089` を返す
3. **`Objects.requireNonNull(name, "name")`** に `null` を渡すと、`NullPointerException: name` になる。捕まえなければ、説明は「Objects.requireNonNull に渡した値が null でした」

## 決定

- クラスリテラルは、値が型の名前の **`Literal`** として記録する（新しいノード型は足さない。文字列や数のリテラルと同じく、「人」のステップでは止まらない）
- 値は `getClass()` と同じ、クラスごとに 1 つの組み込みの物（ADR-029）。使えるメソッドに `isInstance(x)` を足す
- `@lezer/java` は `Dog.class` を式として読めない（`int.class`・`Dog[].class` は読める）ので、読む前に同じ長さの名前に置き換える
- `Objects` は `hash`・`equals`・`hashCode`・`toString`・`isNull`・`nonNull`・`requireNonNull`・`requireNonNullElse` を足す。`Objects::nonNull` のようなメソッド参照も使える

## まだ扱わないもの

- `getSuperclass()`・`cast()`・`getDeclaredFields()` などのリフレクション、`Objects.hash(null)`（本物は警告が出る書き方。`(Object) null` と書けば使える）、`Objects.compare`・`checkIndex`

## 確かめ方

- `tests/cases/class_literals.java`・`class_literal_lock.java`・`objects_methods.java`・`uncaught_require_non_null.java` を、出力と変数の状態の変化で本物と比べる。誤りは `tests/compile-errors/` の `class_literal_*`・`objects_*`
