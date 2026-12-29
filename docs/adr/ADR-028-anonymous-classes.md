# ADR-028: 匿名クラス（`new Comparator<String>() { … }`）

- ステータス: 採用（2026-12-28、田中さん「扱うと決めました」。範囲と見せ方はこの ADR で決めた）
- 日付: 2026-12-29
- 台帳: XR-075（開発に使っていない題材でよく止まった未対応のうち、Java の分）

## 背景

ADR-021・ADR-025 では、匿名クラスを「まだ扱わないもの」とし、「匿名クラス はまだ対応していません」で止めていた。開発に使っていない題材で測ると、Java で止まるいちばん多い理由がこれだった（XR-075）。`Comparator`・`Runnable`・`Iterator` をその場で作る書き方は、ラムダ式より前のコード・メソッドが 2 つ以上あるインターフェース・抽象クラスで、いまもよく使う。

### 本物（OpenJDK 21）で確かめたこと

- クラスの名前は、囲むクラスごとに、ソースに出てくる順で `Main$1`・`Main$2`。入れ子の匿名クラスは `Main$1$1`、入れ子のクラス `In` の中なら `Main$In$1`。`getSimpleName()` は空文字列
- 外側のローカル変数は、作ったときの値を写して持つ（隠れたフィールド `val$x`）。使えるのは、値を変えない（実質的に final の）変数だけ。外側のインスタンスは隠れたフィールド `this$0`（もう 1 つ内側では `this$1`）で指す。`null` の例外の説明にもこの名前が出る（`because "this.val$s" is null`・`because "this.this$0.name" is null`）
- `<>` の型引数は代入先・引数から決まる。`new Predicate<>() { … }.negate()` のように受け取る先のない式では `Object` になる
- 名前は、匿名クラス自身とその上のクラスのメンバー → 外側の変数 → 外側のクラスのメンバー、の順に、内側から探す（本体の中で宣言した変数がいちばん先）

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-028 例 1〜5」（直す前のコードで失敗することを確かめた）。

1. **その場で作った物の見え方**：`main` の中で `Greeter g = new Greeter() { int count = 0; public String greet(String name) { count++; return "Hello, " + name + mark; } };` と書くと、変数 `g` の箱の見出しは `Main$1 (Greeter)`、中身は `count` だけ。外側の変数の写しや、外側の物への参照は、箱の中に出ない
2. **メソッドの呼び出しの見え方**：`g.greet("Aoi")` を呼ぶと、呼び出しの箱は `greet("Aoi")`。中の変数は `this`・外側から持ってきた `mark`・引数の `name`。`compare` のように外側の変数を使わないメソッドには、持ってきた変数は出ない
3. **「人」のステップ**：`new Greeter() { … }` の文では、フィールドの初期化（`int count = 0;`）、変数への代入の順に止まる。`words.sort(new Comparator<String>() { … })` では、`compare` が呼ばれるたびに、その `return` で止まる
4. **外側のフィールドと変数**：メソッドの中で作った `Supplier<Integer>` は、自分の `calls` と、外側の物の `base`（`Main.this.base` とも書ける）を呼ぶたびに書き換えられる。引数 `k` は作ったときの値のまま
5. **誤り**：後で値を変える変数を中で使う・`public` を付け忘れる・メソッドを書き忘れるなどは、javac と同じ文面のコンパイルエラー

## 決定

### 扱う範囲

- **作れる型**：自作のインターフェース・抽象クラス・ふつうのクラス（どれも総称を含む）。組み込みでは `Object`・`Thread`・例外のクラス・`Comparator`・`Comparable`・`Runnable`・`Callable`・`Iterator`・`Iterable`・`AutoCloseable`・`Closeable`・`java.util.function` のインターフェース
- **本体に書けるもの**：フィールド（初期化子つき）、メソッド（上のメソッドの書き換えも、自分だけの補助のメソッドも）。上のクラスのコンストラクタに渡す引数（`new Animal("Pochi") { … }`）
- **型引数**：`new Iterator<Integer>() { … }` も `new Iterator<>() { … }` も
- **参照できるもの**：実質的に final の外側の変数・引数、外側のクラスのインスタンス／static のフィールドとメソッド、`Main.this`・`Main.this.x`。匿名クラスの中の匿名クラス、ラムダ式の中の匿名クラスとその逆も
- **書ける場所**：代入・引数・`return`・フィールドの初期化子・`var`（自分だけのフィールド・メソッドを外から使える）・`new Object() { … }.f()`・`throw new … { … }`
- **一緒に扱えるようになったもの**：名前のあるクラスの `implements Function<…>`・`implements Predicate<…>` など（匿名クラスと同じ仕組み）

### まだ扱わないもの（今までどおり「まだ対応していません」と知らせる）

- `ArrayList`・`HashMap` などコレクションを継ぐもの（`new ArrayList<>() {{ add(1); }}` を含む）、初期化ブロック、匿名クラスの中のクラス、本体のある `enum` の定数、メソッドの中で宣言する名前のあるクラス、`static` でない内部クラス
- `@Override` の付け間違い・同じメソッドの二重定義は、名前のあるクラスと同じく、まだ検査しない（[ADR-029](ADR-029-override-and-getclass.md) で検査するようにした）

### 見せ方

- **名前は本物と同じ `Main$1`** にし、箱の見出しには作るもとの型を添えて `Main$1 (Comparator<String>)` とする。`Main$1` だけではどこで作った物か分からず、`Comparator` だけでは本物の `getClass().getName()`・例外の表示とつながらない
- **呼び出しの箱は、ふつうのメソッドと同じ名前**（`greet("Aoi")`）。ラムダ式の `lambda` のような特別な名前は付けない（メソッドには名前があるため）。`this` の型は `Main$1`
- **外側から写した変数は、それを使うメソッドのローカル変数として見せる**（ラムダ式と同じ。ADR-010）。物のフィールドとして `val$mark` を見せると、書いていない名前が箱に増える
- **外側の物への参照（`this$0`）は見せない**。`null` の例外の説明だけは、本物の文面に合わせて `this.this$0.name` と出る
- **オレンジ（評価中の式）は `new 型(…)` までにし**、本体は含めない（作っただけで本体全体が色づくのを避ける。PyVisualizer の ADR-008 と同じ考え）

### 作り

- **新しいノード型は足さない**。パーサーは匿名クラスを、囲むクラスの入れ子のクラスの宣言（`ClassDeclaration`。`anonymous` に作るもとの型）として置き、式は `NewExpression` に名前（`anonymous: 'Main$1'`）だけを持たせる。画面のノードの分類・言語プロファイルはそのまま使える
- **静的な検査**は、匿名クラスの本体を、式のある場所で検査する（外側の変数が見えるように）。`javac` の文面の `<anonymous Main$1>`・`<anonymous Runnable>` の書き分けも合わせる
- **評価器**は、外側の物・写した変数・型引数を、列挙されない `__inner` に持つ（画面・トレースの比較に出ない）
- **変数の状態の比較**（JDI）：本物ではフィールドの `val$x`・`this$0` を両側とも比べから外す

## 確かめ方

- `tests/cases/anonymous_scope.java`・`anonymous_library.java`・`uncaught_anonymous.java`・`implements_function.java`：出力・例外・変数の状態の変化を本物と比べる
- `tests/compile-errors/anon_*.java` と `override_not_public.java`：`javac` の 1 つ目の誤りの行と文面を比べる
- 例 1〜5 を `tests/adr-examples.test.js` に。test:dom で、匿名クラスのないプログラムの画面が変わらないことを確かめる
