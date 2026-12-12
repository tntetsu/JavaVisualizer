# ADR-019: キュー・スタック・優先度つきキュー（ArrayDeque・LinkedList・Stack・PriorityQueue）

- ステータス: 採用（2026-12-12、田中さんの確認。「この案のとおり実装してください」）
- 日付: 2026-12-12
- 台帳: XR-049（キュー・スタック・優先度つきキュー・集合・順序つきの対応表を各言語でそろえる）

## 背景

幅優先探索（キュー）・深さ優先探索とかっこの対応（スタック）・ダイクストラ法（優先度つきキュー）は、アルゴリズムの授業でも開発でもよく使う。いまの Java 版では、`ArrayDeque`・`LinkedList`・`Stack`・`PriorityQueue` のどれも `cannot find symbol` で止まる（`HashSet`・`TreeSet`・`TreeMap` は ADR-009 で動く）。

Java で最初に見せ方を決めると、ほかの言語（C++ の `queue`・`stack`・`priority_queue`、Go の `container/heap`、Rust の `VecDeque`）がそれを写せる（台帳 XR-049 の「進め方の手がかり」）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-019 例 1〜4）、`tests/cases/queues_basic.java`・`queues_algorithms.java`・`queues_more.java`・`queues_cme.java`・`queues_exceptions.java`・`uncaught_empty_stack.java`（本物の Java と出力・例外・変数の状態の変化を比べる）、`tests/compile-errors/` の 10 種（`queue_*`・`deque_*`・`pq_*`・`stack_push_wrong_type`・`collections_sort_deque`）。サンプルは `samples/35_queue_bfs.java`。

```java
Deque<Integer> stack = new ArrayDeque<>();
stack.push(1); stack.push(2); stack.push(3);
System.out.println(stack);        // [3, 2, 1]（先頭＝次に pop されるものが左）
Queue<Integer> q = new LinkedList<>();
q.offer(1); q.offer(2); q.offer(3); q.poll();
System.out.println(q);            // [2, 3]（先頭＝次に poll されるものが左）
Stack<Integer> s = new Stack<>();
s.push(1); s.push(2); s.push(3);
System.out.println(s);            // [1, 2, 3]（Stack だけは、上＝次に pop されるものが右）
PriorityQueue<Integer> pq = new PriorityQueue<>();
for (int x : new int[]{5, 1, 4, 2, 3}) pq.add(x);
System.out.println(pq);           // [1, 2, 4, 5, 3]（ヒープの配列の順。小さい順ではない）
System.out.println(pq.poll());    // 1
new ArrayDeque<Integer>().pop();  // NoSuchElementException
```

- メモリのビューで、`stack` はヒープの `ArrayDeque<Integer>(3)` を指し、中身は `[3, 2, 1]` と、リストと同じ形で並ぶ（コールスタックのビューでも `[3, 2, 1]`）。並びは `println` と同じ（本物の繰り返しの順）
- `PriorityQueue` は、本物の `println` と同じヒープの配列の順で見せる。小さい順に並べ直しはしない（`poll` のたびに並びが入れ替わるのが見え、ヒープの説明に使える）
- `Stack` は `java.util.Vector` の仲間なので、本物と同じく下から上へ並べる（右端が上）。`ArrayDeque` をスタックに使うと左端が上になる。この違いは本物の `println` と同じなので、そのまま見せる
- 空の `Stack` の `pop()` は `EmptyStackException`、空の `ArrayDeque`・`LinkedList` の `pop()`・`remove()`・`element()`・`getFirst()` と空の `PriorityQueue` の `remove()` は `NoSuchElementException`、`poll()`・`peek()` は `null`（本物と同じ）
- `ArrayDeque`・`PriorityQueue` に `null` を入れると `NullPointerException`（本物と同じ。`LinkedList`・`Stack` は入る）

## 決定

**表現**（ADR-007・ADR-009 と同じく、JS の配列に列挙されない印を付ける。配列のビューがそのまま使える。Python 版の `deque` と同じ考え方）：

| Java | 表現 | 並び |
|---|---|---|
| `LinkedList` | リスト（`__jlist: 'LinkedList'`）。`List` のメソッドがそのまま使える | 先頭から |
| `Stack` | リスト（`__jlist: 'Stack'`）。`List`（`Vector`）のメソッドも使える | 下から上（右端が上） |
| `ArrayDeque` | リストと同じ印（`__jlist: 'ArrayDeque'`）＋列挙されない欄 `__dq`（本物の環状の配列 `elements`・`head`・`tail`） | 先頭から |
| `PriorityQueue` | リストと同じ印（`__jlist: 'PriorityQueue'`）＋列挙されない比べ方（`Comparator`・ラムダ式。なければ自然な順序） | ヒープの配列の順（本物の `siftUp`・`siftDown` を再現） |

- 案では `ArrayDeque`・`PriorityQueue` に新しい印 `__jqueue` を付けるとしていたが、実装ではリストと同じ印 `__jlist` に種類を入れた（リスト・集合を扱う所（表示・ストリーム・`toString`・JSON・スナップショットの複製）をそのまま使えるため。利用者に見える違いはない）。`List` でないことは、静的な検査（`get(i)` などはコンパイルエラー）と、`instanceof List`・`equals`・`hashCode`（中身で比べない）で本物に合わせる
- `PriorityQueue` の並べ替えは写しの上で行い、終わってから見せる配列に書き戻す。比べ方（ラムダ式・`compareTo`）を呼んでいる途中の、並べ替えの途中の中身は見せない（本物の変数の状態の比較でも、途中は JDK の中なので見えない）
- `PriorityQueue` に比べ方なしで `Comparable` でないオブジェクトを入れると、1 つ目でも `ClassCastException`（本物と同じ。`compareTo` は呼ばない）
- **画面**：型の名前（`ArrayDeque<Integer>(3)` など）と要素の並びだけで見せ、先頭・上に印は付けない。画面（JSVisualizer の作業ブランチ）は変えない。先頭・上の印が要ると分かったら、言語プロファイルに項目を足す形で別の ADR にする
- **インターフェースの型**：`Queue<E>`・`Deque<E>` を型として使える。静的な検査は、変数の型で使えるメソッドを決める（`Queue<Integer> q` に `q.push(1)` はコンパイルエラー `cannot find symbol`。本物と同じ）。`List<Integer> l = new LinkedList<>()` も使える
- **足すメソッド**：
  - `Queue`：`add`・`offer`・`remove()`・`poll`・`element`・`peek`
  - `Deque`：上に加えて `push`・`pop`・`addFirst`・`addLast`・`offerFirst`・`offerLast`・`removeFirst`・`removeLast`・`pollFirst`・`pollLast`・`getFirst`・`getLast`・`peekFirst`・`peekLast`
  - `Stack`：`push`・`pop`・`peek`・`empty`・`search`（と `List` のメソッド）
  - `PriorityQueue`：`Queue` のメソッドと、`new PriorityQueue<>(比べ方)`・`new PriorityQueue<>(容量, 比べ方)`・`new PriorityQueue<>(コレクション)`
  - 共通：`size`・`isEmpty`・`contains`・`clear`・`addAll`・`remove(Object)`・`forEach`・`stream`・`iterator`・拡張 `for`・`toString`・`equals`（`ArrayDeque`・`PriorityQueue` は本物と同じく中身で比べない）
- **ConcurrentModificationException**：拡張 `for`・`iterator()` は、種類ごとの本物のイテレーターを再現する。`LinkedList`・`Stack`・`PriorityQueue` は変更の回数（`modCount`）で見る。`ArrayDeque` は変更の回数を持たず、はじめの要素の数だけ進み、環状の配列の空いた所に当たったら投げる（本物では、拡張 `for` の途中で末尾に足しても先頭から除いても止まらず、真ん中から除くと止まる）。`iterator().remove()` も 4 つとも本物と同じ進み方
- **位置の例外の文面**：`LinkedList` は `Index: 5, Size: 3`、`Stack` は `Array index out of range: 5`（負の位置は中の配列の容量で `Index -1 out of bounds for length 10`。本物の `Vector` と同じ）
- `Collections.sort`・`reverse`・`swap` に `ArrayDeque`・`PriorityQueue` を渡すとコンパイルエラー（`no suitable method found for sort(ArrayDeque<Integer>)`）
- 直す途中で見つけた前からの抜け：`Collection<Integer>` の変数に `c.remove(x)`（`x` は `int`）を呼ぶと、位置で除いていた（本物は `remove(Object)` で値で除く）。`Collection`・`Set`・`Queue` の型の `remove` には「値で除く」の印を付けた
- `java.util` なので `import` が要る

**本物と違う点**（授業の範囲ではまず出ない）：

- `ArrayDeque` の中の配列の容量・`head`・`tail` は見せない（並びだけ）
- `descendingIterator`・`removeFirstOccurrence`・`listIterator` などのあまり使わないメソッドと、`toArray` は「〜はありません（まだ対応していないメソッドかもしれません）」のコンパイルエラー
- `ArrayList` の拡張 `for` の途中の変更は、これまでどおり検出しない（ADR-009）

## 確かめたこと

- 本物の Java と、出力・例外（`tests/cases/queues_*.java`・`uncaught_empty_stack.java`、`samples/35_queue_bfs.java`）と、変数の状態の変化の列（JDI。`TraceStates.java` が `ArrayDeque` の `elements`・`head`・`tail`、`LinkedList` のつながり、`Stack` の `elementData`・`elementCount`、`PriorityQueue` の `queue`・`size` を読み、`println` と同じ並びで書く）が一致。`ArrayDeque` が環状の配列の端を回り込むとき・広がるとき、`PriorityQueue` を比べ方（ラムダ式・`Comparator.comparing`・`Collections.reverseOrder()`・`TreeSet` の比べ方の引き継ぎ）・自作の `Comparable` で使うとき、`remove(Object)`・`removeIf`・`new PriorityQueue<>(コレクション)` の並び、拡張 `for` の途中の変更（4 種 × 3 通り）・`iterator().remove()` でも一致
- コンパイルエラー 10 種の行と `javac` の文面が一致
- ADR-019 の例 1〜4 は、直す前のコードで 4 つとも失敗することを確かめてから足した
