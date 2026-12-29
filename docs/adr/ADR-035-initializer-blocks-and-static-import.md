# ADR-035: 初期化ブロックと `import static`

- ステータス: 採用（2026-12-29、田中さん「XR-075 の Java の分も続けて進めてください」。範囲はこの ADR で決めた）
- 日付: 2026-12-29
- 台帳: XR-075（開発に使っていない題材でよく止まった未対応のうち、Java の分）

## 背景

XR-075 の表のうち、匿名クラスは [ADR-028](ADR-028-anonymous-classes.md) で済んだ。残りから、授業か開発でときどき使い、今の作りに小さく足せるものを選んだ：初期化ブロック、`import static`、`System.out.format`。

確かめる中で、元からの誤りが 1 つ見つかった。フィールドの初期化子が、同じ名前のコンストラクタの引数を読んでいた（下の例 2）。エラーにならず、答えだけが本物と違っていた。

### 本物（OpenJDK 21）で確かめたこと

- 初期化ブロックは、フィールドの初期化子と、書いた順に実行する。`static` のものはクラスを初めて使うときに 1 回、そうでないものは `new` のたび（上のクラスのコンストラクタのあと、自分のコンストラクタの本体の前。`this(…)` で始まるコンストラクタでは、呼んだ先で 1 回だけ）
- `static` の初期化の中の例外は `ExceptionInInitializerError` に包まれ（`Error` の下のものはそのまま）、そのクラスをもう一度使うと `NoClassDefFoundError: Could not initialize class …`
- `import static` した名前より、自分のクラス（と上・外側のクラス）の同じ名前のメソッドが先

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-035 例 1〜4」（直す前のコードで失敗することを確かめた）。

1. **初期化ブロック**：`static int[] sq = new int[3]; static { for (int i = 0; i < 3; i++) sq[i] = i * i; }` が動き、「人」のステップは、ブロックの中の文に 1 つずつ止まる。呼び出しの箱 `static { }` の中に `i` が見える。コンストラクタを書いていないクラス `P` の `{ int k = 2; x = k; }` では、呼び出しの箱 `P()` の中に `this` と `k` が見える
2. **コンストラクタの引数と取り違えない**：`int x = 5; int y = x + 1; P(int x) { }` のとき、`new P(100).y` は `6`（前は `101`）
3. **`import static`**：`import static java.lang.Math.max;` と書けば `max(1, 2)`、`import static java.lang.Math.*;` と書けば `sqrt(4)`・`PI` が使える。`import static java.lang.Math.maxx;` は、その行のコンパイルエラー
4. **`static` の初期化の中の例外**：`static int v = 1 / 0;` のクラスを使うと `ExceptionInInitializerError`、もう一度使うと `NoClassDefFoundError`

## 決定

- 初期化ブロックそのものは止まる場所にせず、中の文にだけ止まる
- コンストラクタのないクラスに `static` でない初期化ブロックがあれば、引数なしのコンストラクタの呼び出しとして見せる（本物の `<init>` と同じ。ブロックの変数の置き場になる）。初期化ブロックのないクラスの見え方は変えない
- `static { … }` は、`static { }` という名前の呼び出しの箱の中で実行する（本物のスタックトレースの `<clinit>`。ブロックの変数の置き場）
- `import static` した名前は、`Math.max(1, 2)` と書いたのと同じに実行する
- `enum` の中の、名前だけの `values()`・`valueOf(…)`・`name()`・`ordinal()`・`compareTo(…)` も使えるようにする（`static` の初期化ブロックで表を作る書き方に要る）

## まだ扱わないもの

- メソッドの中のクラス、コレクションを継ぐ匿名クラス（`new ArrayList<>() {{ add(1); }}`）、匿名クラスの中のクラス
- `BigInteger`・`BigDecimal`・`LocalDate`
- `import static` の `*` が 2 つ以上あり、同じ名前のメソッドが両方にあるときの選び分け（先に書いたほうを使う）
- 匿名クラスの初期化ブロックの中で宣言した変数は、動くが、箱には出ない
- `final` のフィールドに、初期化ブロックでもコンストラクタでも値を入れ忘れた誤り
- 自作の `name(String)` のように、同じ名前で引数の違うメソッドを `enum` に書いたときの `name()`
