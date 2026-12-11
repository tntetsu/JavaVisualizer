# ADR-018: ライブラリの準備で見つけたエンジンの抜けを直す（入れ子のクラスの名前・外の static・iterator・範囲の形）

- ステータス: 採用（2026-12-11、田中さん「エンジンの抜け 4 つを直してください」）
- 日付: 2026-12-11
- 関係：抜けを見つけたのは [ADR-017](ADR-017-interpreter-library.md) の「調べる中で見つけた、エンジンの抜け」。コレクションは [ADR-007](ADR-007-collections-and-wrappers.md)・[ADR-009](ADR-009-maps-and-sets.md)、ストリームの見せ方は [ADR-011](ADR-011-streams.md)、静的な検査は [ADR-004](ADR-004-static-checks.md)

## 背景

インタープリター単体（ADR-017）の Known Limitations を作るために本物の Java と比べて、エンジンの抜けを 4 つ見つけ、0.1.0 では Known Limitations に書いた。田中さんの指示で直す。直す途中で、本物と違う所がさらに 4 つ見つかったので、一緒に直す。

## 決定

### 1. 入れ子のクラスの名前は、本物の `getClass().getName()` と同じ `Main$E`

捕まえられなかった例外の文面・`printf` の `%s`・`Object.toString()` の既定（`Main$Point@…`）で、入れ子のクラスの名前を `Main$E` と書く（前は `Main.E`）。画面の日本語・英語の文面、ライブラリの `error.type`・`class` もそろう。`enum` の `valueOf` の文面（`No enum constant Main.Color.PURPLE`）は、本物が `getCanonicalName()` を使うので `Main.Color` のまま。変数のビューの型の名前（`Point`）は変えない。

### 2. 入れ子のクラスの中から、外側のクラスの static のフィールド・メソッドを名前だけで使える

`static class P { int f() { return c; } }` の `c`、`twice(3)` のように、外側のクラスの static のフィールド・メソッドを名前だけで使える（内側から外側へ順に探す。本物と同じ）。外側のクラスのインスタンスのフィールド・メソッドは、static の入れ子のクラスからは使えないので、`javac` と同じコンパイルエラー（`non-static variable x cannot be referenced from a static context`・`non-static method m() cannot be referenced from a static context`）にする。

### 3. `iterator()`（`hasNext`・`next`・`remove`）

リスト・集合・マップの `keySet()`・`entrySet()`・`values()` に `iterator()` を足す（`import java.util.Iterator;` か `java.util.*` が要る。本物と同じ）。

- `next()` は、終わりのあとでは `NoSuchElementException`。イテレーターの外でコレクションを変えたら、次の `next()`・`remove()` で `ConcurrentModificationException`（集合・マップは ADR-009 の変更の回数で。リストは変更の回数を持たないので、長さが変わったことで）
- `remove()` は、`next()` の前・2 回続けては `IllegalStateException`、`List.of`・`Set.of` では `UnsupportedOperationException`。マップのビューの `remove()` は元のマップから除く
- 画面では、イテレーターの中身を見せず、`Iterator` の 1 語で書く（ストリームと同じ扱い。ADR-011）。本物の内部の欄（`cursor`・`expectedModCount` など）は JDK のクラスごとに違い、初学者の役に立たないため。ライブラリの値の JSON は `{"type": "iterator", "class": "Iterator"}`
- 変数の状態の比較では、両側とも `<Iterator>` と書く（本物の `HashMap$KeyIterator` などの名前はそろえない。`Scanner` も `Iterator` を実装しているので除く）

### 4. 範囲の形・位置の形・モジュールの語・`<>` の推論

- `Arrays.sort(配列, 始め, 終わり)`・`Arrays.sort(配列, 始め, 終わり, 比べ方)`・`Arrays.fill(配列, 始め, 終わり, 値)` を足す（前は `internal-error`）。範囲の誤りは本物と同じ例外と文面（`IllegalArgumentException: fromIndex(2) > toIndex(1)`・`ArrayIndexOutOfBoundsException: Array index out of range: 5`）。当てはまる形のない引数の数は `javac` と同じコンパイルエラー（`no suitable method found for fill(int[],int,int,int,int)`。前は通っていた）
- `list.addAll(位置, コレクション)` を足す（前は `internal-error`）。位置の誤りは本物と同じ `IndexOutOfBoundsException: Index: 20, Size: 8`
- `to`・`with`・`requires` などのモジュールの宣言の語を、変数・引数・メソッドの名前に使える（`@lezer/java` はどこでも予約語として読むので、読む前に別の語に置き換え、名前は元のソースから切り出す）
- 代入先の型がない所（メソッドの受け手・`var`）の `new ArrayList<>(コレクション)`・`new HashMap<>(マップ)` の `<>` を、引数の型から決める（`new ArrayList<>(List.of(1, 2)).get(0) + 1` が前はコンパイルエラー。`var copy = new ArrayList<>(List.of("b"))` は `ArrayList<String>` になる）

## 利用者に見える例

例 1（入れ子の例外の名前）：

```java
public class Main {
    static class BankException extends RuntimeException {
        BankException(String m) { super(m); }
    }
    public static void main(String[] args) {
        throw new BankException("not enough money");
    }
}
```

- 表示される：英語の表示で `Exception in thread "main" Main$BankException: not enough money (line 6)`（日本語の表示の中のクラスの名前も `Main$BankException`）
- 表示されない：`Main.BankException`

例 2（外側の static を名前だけで）：

```java
public class Main {
    static int count = 5;
    static int twice(int x) { return x * 2; }
    static class Counter {
        int next() { count++; return twice(count); }
    }
    public static void main(String[] args) {
        System.out.println(new Counter().next());
    }
}
```

- 表示される：`12`
- 外側のクラスのインスタンスのフィールド（`int size;`）を `Counter` の中で名前だけで使うと、実行する前にコンパイルエラー（`non-static variable size cannot be referenced from a static context`）

例 3（iterator）：

```java
import java.util.*;

public class Main {
    public static void main(String[] args) {
        Set<Integer> set = new HashSet<>(List.of(5, 2, 8, 1, 4));
        Iterator<Integer> it = set.iterator();
        while (it.hasNext()) {
            int x = it.next();
            if (x % 2 == 0) it.remove();
        }
        System.out.println(set);
    }
}
```

- 表示される：`[1, 5]`。変数のビューで `it` の値は `Iterator` の 1 語
- 表示されない：イテレーターの中の欄（`cursor` など）

例 4（範囲の形・位置の形・`to`・`<>`）：

```java
int[] a = {5, 4, 3, 2, 1};
Arrays.sort(a, 1, 4);                // {5, 2, 3, 4, 1}
List<Integer> l = new ArrayList<>(List.of(1, 2));
l.addAll(1, List.of(7, 8));          // [1, 7, 8, 2]
int to = new ArrayList<>(List.of(10, 20)).get(0) + 1;   // 11
```

- 表示される：`[5, 2, 3, 4, 1] [1, 7, 8, 2] 11`（エラーにならない）

同じ例を `tests/adr-examples.test.js`（「ADR-018 例 1〜4」）に置いた。どれも、直す前のコードで失敗することを確かめた。

## 確かめたこと

- 本物の Java との比較に、テストのプログラムを足した：`tests/cases/` の `uncaught_nested_exception`・`nested_outer_static`・`arrays_range`・`module_words_as_names`・`iterator_basic`・`diamond_from_arg`・`list_addall_index`、`tests/compile-errors/` の `nested_outer_instance_field`・`nested_outer_instance_method`・`arrays_fill_args`。出力・例外・変数の状態の変化（JDI）が本物と同じ
- 実行中のエンジンの誤り（`internal-error`）を起こす形は、今わかっているものがなくなった。ライブラリのテストから、`Arrays.sort(a, 0, 1)` を使っていた例を外し、その行は理由つきで `tests/coverage-allowlist.json` に登録した

## 影響

- 画面：入れ子のクラスの名前が `Main$E` の形になる所（例外の文面・`toString()` の既定）と、`var` と `<>` で型引数が決まるようになった変数の型の名前（`ArrayList<String>`）が変わる（`npm run test:dom` で読む）
- ライブラリ：トレースの中身が変わる（形は同じ）ので、次の版は 0.1.1（PATCH）。Known Limitations の表から 4 つの行を外した
