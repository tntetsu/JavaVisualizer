# ADR-022: java.util.Random（種を決めた乱数を本物と同じ列に）

- ステータス: 採用（2026-12-12、田中さんが承認）
- 日付: 2026-12-12
- 台帳: XR-051（種を決められる乱数を、Java（java.util.Random）と Go（math/rand）でも使えるようにする）

## 背景

`Random rnd = new Random(42); rnd.nextInt(6)` は、さいころ・シミュレーション・テストのデータ作りで、授業でも開発でもよく使う。いまは `Math.random()` だけで、`java.util.Random` は `cannot find symbol` で止まる（`docs/library.md` の Known Limitations）。Python（`random.seed`）・C（`srand`）は、種を決めれば本物と同じ列を出し、本物と比べるテストにしている（PyVisualizer ADR-013・CppVisualizer ADR-002）。

`java.util.Random` の計算は仕様（API の説明）で決まっている：48 ビットの線形合同法（`seed = (seed * 0x5DEECE66D + 0xB) mod 2^48`）と、`nextInt(bound)`・`nextDouble()` などの取り出し方。同じ計算をすれば、種を決めたときの列は本物と同じになる。

## 利用者に見える例

```java
import java.util.*;

Random rnd = new Random(42);
System.out.println(rnd.nextInt(6) + 1);      // 3（本物の Java と同じ。次は 4）
rnd.nextInt(6);
System.out.println(rnd.nextInt());           // -1360544799（本物と同じ）
System.out.println(rnd.nextDouble());        // 0.047939305137387644（表示の桁も同じ）
System.out.println(rnd.nextBoolean());       // true
List<Integer> xs = new ArrayList<>(List.of(1, 2, 3, 4, 5));
Collections.shuffle(xs, new Random(7));
System.out.println(xs);                      // [5, 4, 1, 3, 2]（本物と同じ並び）
rnd.nextInt(0);                              // IllegalArgumentException: bound must be positive
```

1. **列**：種を決めた `Random` の `nextInt()`・`nextInt(n)`・`nextInt(a, b)`・`nextLong()`・`nextDouble()`・`nextBoolean()`・`nextGaussian()` と `setSeed(…)` は、本物と同じ値の列を出す。`Collections.shuffle(list, rnd)` も本物と同じ並びにする
2. **種を決めない `new Random()`・`Collections.shuffle(list)`**：本物と同じく、実行ごとに違う列（Python の `seed()` を呼ばないときと同じ）。ステップ実行では、1 回の実行の中の値は何度戻っても同じ（記録したトレースを見るため）
3. **メモリのビュー**：`rnd` は `Random` の 1 語（`Scanner` と同じ。中の種は見せない。本物の内部の欄 `seed` は `AtomicLong` で、学ぶ人には意味が読めないため）
4. **誤り**：`nextInt(0)`・`nextInt(5, 5)` は本物と同じ `IllegalArgumentException` と文面。`import java.util.Random;`（か `java.util.*`）がなければ `cannot find symbol`

## 決定

- `java.util.Random` を組み込みのクラスとして足す（`Scanner` と同じく、組み込みのオブジェクト。`builtins.js`）。中の状態は 48 ビットの種（`BigInt`）で、計算は本物の API の説明のとおり：`next(bits)`、`nextInt()`＝`next(32)`、`nextInt(bound)`（2 のべき乗なら掛け算、ほかは棄却して取り直す）、`nextInt(origin, bound)`（Java 17 からの形。本物の `RandomSupport.boundedNextInt` と同じ）、`nextLong()`、`nextDouble()`（`next(26)`・`next(27)` から 53 ビット）、`nextBoolean()`、`nextGaussian()`（本物と同じ極座標法と、2 つ目の値の取っておき）、`setSeed(long)`
- 種を決めない `new Random()` は、実行ごとに違う種（JS の乱数から）で始める。`Math.random()` は今のまま（種 42 の同じ列。ADR-002 のころからの決まりで、題材の見え方を変えないため）
- `Collections.shuffle(list, rnd)` を、本物と同じ手順（後ろから `swap(list, i - 1, rnd.nextInt(i))`）で足す。`Collections.shuffle(list)` は種を決めない `Random` で同じ手順
- 静的な検査：`Random` の型・`new Random()`・`new Random(long)`・メソッドの引数と戻り値の型（`nextInt` は `int`、`nextLong` は `long` など）。`import` がなければ `cannot find symbol`
- 本物と比べるテスト：種を決めたプログラムを `tests/cases/` に置き（出力・変数の状態の変化）、JDI 側の `Random` の値は今の決まりのとおり `<Random>`。多くの種と上限で値の列を比べるテスト（`tests/format.test.js` のように、本物の Java の小さなプログラムで列を作って比べる）を足す
- **まだ扱わないもの**：`ints()`・`doubles()` などのストリーム、`SecureRandom`・`ThreadLocalRandom`・`RandomGenerator`（Java 17 の新しい乱数の仕組み）、`nextBytes`・`nextFloat`（`float` はまだないため）

## 確かめ方

- 上の例 1〜4 を `tests/adr-examples.test.js` に ADR-022 例として足す（直す前のコードで失敗することを確かめる）
- 本物の Java と、出力・例外と変数の状態の変化の列を比べる（`tests/cases/`）。値の列は、種と上限の組み合わせを多く作って本物と比べる
- `docs/library.md`・`en` の Known Limitations から `java.util.Random` の行を外し、種を決めたときの列は本物と同じと書く
