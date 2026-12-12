# ADR-024: Arrays.asList（配列のビュー）と Arrays.deepToString

- ステータス: 採用（2026-12-12、田中さんが ★1・★2 とも案 a に決めた）
- 日付: 2026-12-12
- 台帳: なし（2026-12-12 の田中さんの依頼の 3「範囲の外で気づいたもの」）

## 背景

`Arrays.asList(3, 1, 2)` は、リストを短く作る書き方として、授業でも開発でもよく使う（`new ArrayList<>(Arrays.asList(…))` の形も多い）。`Arrays.deepToString(grid)` は 2 次元配列を表示する定番。どちらも、いまは `cannot find symbol` で止まる。

`Arrays.asList(配列)` は**配列の写しではなく、配列をそのまま使うリスト（ビュー）**で、リストへの `set` は配列を変え、配列への代入はリストに見える。`add`・`remove` は `UnsupportedOperationException`。「リストを並べ替えたら元の配列も並んだ」「`add` したら例外」は、よく出会う落とし穴で、メモリのビューで見せる価値がある。

### 本物（OpenJDK 21）で確かめたこと

```java
int[][] grid = {{1, 2}, {3, 4}};
System.out.println(Arrays.deepToString(grid));          // [[1, 2], [3, 4]]
String[] names = {"b", "a", "c"};
List<String> view = Arrays.asList(names);
view.set(0, "z");
names[1] = "y";
System.out.println(view + " " + Arrays.toString(names)); // [z, y, c] [z, y, c]（どちらから変えても両方に見える）
Collections.sort(view);
System.out.println(Arrays.toString(names));             // [c, y, z]（リストを並べ替えると配列も並ぶ）
List<Integer> xs = Arrays.asList(3, 1, 2);
xs.add(4);                                              // java.lang.UnsupportedOperationException
int[] prim = {1, 2};
System.out.println(Arrays.asList(prim).size());         // 1（int[] は 1 つの要素。List<int[]> になる）
Object[] deep = {1, new int[]{2, 3}, new String[]{"x"}, null};
System.out.println(Arrays.deepToString(deep));          // [1, [2, 3], [x], null]
```

## 利用者に見える例

1. **ビュー**：上の `view.set(0, "z")` と `names[1] = "y"` のあと、`println(view)` も `Arrays.toString(names)` も `[z, y, c]`。`Collections.sort(view)` のあとの `names` は `[c, y, z]`
2. **大きさは変えられない**：`Arrays.asList(3, 1, 2).add(4)` は `UnsupportedOperationException`（`clear` も）。`set`・`sort` はできる。`new ArrayList<>(Arrays.asList(5, 6))` は普通のリストで、`add` できる
3. **メモリのビュー**：`view` の箱から `names` の配列の箱へ矢印が出て、2 つの変数が同じ中身を使っていることが見える（★2）
4. **`deepToString`**：入れ子の配列を何段でも `[[1, 2], [3, 4]]` の形で書く。`null` は `null`、配列でない要素は `toString` と同じ

## 決定（★は田中さんが決めた所）

### ★1 中身：本物と同じく、配列のビューにする（案 a）

- **案 a（採用）**：リストは配列をそのまま使う。リストの `set`・`sort`・`replaceAll` は配列を書き換え、配列への代入はリストに見える（本物と同じ）
- 案 b：作った時点の写し。作りは簡単だが、上の例 1 が本物と違う結果になる（基準の「本物に合わせる」に合わない）

### ★2 メモリのビューでの見せ方

- **案 a（採用）**：リストの箱は `Arrays.asList` の見出しで、中に 1 本、配列の箱への矢印（欄 `a`）を持つ（本物の `Arrays$ArrayList` も、配列を指す欄 `a` を 1 つ持つだけ）。要素は配列の箱に並ぶ
  - **実装で分かったこと**：画面は 1 つの値に 1 つの見せ方（種類）しか持てないので、変数のビュー（コールスタック）の値も、ほかのリストの `[…]` ではなく、箱と同じ形の `Arrays.asList{a: {…}}` になる（案に書いた「変数のビューは `[z, y, c]`」はできなかった。`println` などの文字列は本物と同じ `[z, y, c]`）
- 案 b：リストの箱に要素を並べる（ほかのリストと同じ見た目）。配列と中身を共有していることは見えない

### 範囲

- `Arrays.asList(要素…)`・`Arrays.asList(配列)`。`get`・`set`・`size`・`isEmpty`・`contains`・`indexOf`・`toString`・`equals`・拡張 `for`・`forEach`・`stream`・`Collections.sort`・`list.sort`・`replaceAll`・`new ArrayList<>(…)` などの引数
- `add`・`clear` は、本物と同じ `UnsupportedOperationException`。`remove(値)`・`removeIf` は、消すものがあるときだけ `UnsupportedOperationException: remove`（ないときは `false` を返す。本物で確かめた）
- `Arrays.asList(int[])` は本物と同じく `List<int[]>`（要素 1 つ）。静的な検査も `List<int[]>` の型にする
- `Arrays.deepToString(Object[])`：入れ子の配列を何段でも。自分自身を含む配列の `[...]` は扱わない（本物は `[[...]]` と書く。配列に自分を入れる題材はまれ）
- 変数の状態の比較（JDI）：本物の `Arrays$ArrayList` は、ほかのリストと同じ `[z, y, c]` の書き方にそろえる（`tests/tools/TraceStates.java` と `tests/tools/state-changes.js`）

## 作り

- `src/engine/values.js` の `makeAsList`：配列を指す JS の `Proxy`（`__jlist` は `'Arrays.asList'`、`__jbacking` は配列）。要素の読み書きと長さを配列に通す。記録の写し（`javaCloneHook`）は、リストの写しから同じ写しの中の配列の写しを指す
- `src/engine/collections.js` の `asListMethod`：大きさを変えるメソッドの例外（本物の `AbstractList` と同じ）。`instanceof ArrayList` は `false`
- 静的な検査：`Arrays.asList` の戻り値の型、要素の型が合わないときの `inference variable T has incompatible bounds`、`deepToString(int[])` の `no suitable method found`
- `src/lang/java.js`：Arrays.asList のリストを、欄 `a` を 1 つ持つオブジェクトとして見せる

## 確かめ方

- 上の例 1〜4 を `tests/adr-examples.test.js` に ADR-024 例として足す（直す前のコードで失敗することを確かめる）
- 本物と比べる：`tests/cases/` に、ビューの書き換え（両方向）・`sort`・`UnsupportedOperationException`・`asList(int[])`・`deepToString` の入れ子と `null` のプログラムを置き、出力・例外・変数の状態の変化を比べる。`tests/compile-errors/` に、`List<Integer> xs = Arrays.asList(new int[]{1})` の型の誤り（javac の文面は `incompatible types: inference variable T has incompatible bounds`）
- README・マニュアルの使える範囲に `Arrays.asList`・`Arrays.deepToString` を足す
