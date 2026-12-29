# ADR-034: まだ対応していないクラス・メソッドを、書き間違いと言わない

- ステータス: 採用（2026-12-29、田中さん「XR-074 の Java の分も続けて進めてください」）
- 日付: 2026-12-29
- 台帳: XR-074（Python の分は PyVisualizer の ADR-051。文面をそろえた）

## 背景

正しい Java のプログラムが、このツールがまだ対応していないために止まったとき、書き間違いのように知らせていた。

- `BigInteger b;` は「型 BigInteger が見つかりません（クラス名のつづりを確かめてください）」
- メソッドは、本当の書き間違い（`"abc".lenght()`）にも「まだ対応していないメソッドかもしれません」と添えていた
- 英語はどれも `cannot find symbol` だけ

## 決定

本物の JDK 21 から作った名前の表（`src/engine/known-names.js`）で、見つからない名前を引く。

| 場合 | 日本語 | 英語 |
|---|---|---|
| Java にある | 「BigInteger（java.math.BigInteger）は Java にはありますが、このツールはまだ対応していません」 | `java.math.BigInteger exists in Java, but it is not supported yet` |
| Java にない（表のあるクラスのメソッド・フィールド、表のあるパッケージのクラス） | 「String に lenght(…) はありません（つづりを確かめてください）」 | `cannot find symbol`（`javac` と同じ） |
| どちらか分からない（表にないパッケージの `import` から来た名前。表にないクラスの static メソッドも、同じ形で両方を書く） | 「…（import のつづりを確かめてください。まだ対応していないだけかもしれません）」 | `cannot find symbol (Foo: check the spelling; it may also just not be supported yet)` |

- 止まる時点（実行の前）と、エラーの種類（コンパイルエラー）は変えない
- 表は、よく使う `java.` のパッケージ（`java.util`・`java.math`・`java.io`・`java.time` など 21 個）の公開のクラスと、このツールが持つクラスの公開のメソッド・フィールドの名前。手で書かず、`node scripts/gen-known-names.mjs` で作る
- 配列の `size()`、`Object` の変数からの呼び出しなど、本物でも誤りになるものの文面は変えない

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-034 例 1〜5」（日本語・英語の両方。直す前のコードで失敗することを確かめた）。

1. `BigInteger b = null;` は「BigInteger（java.math.BigInteger）は Java にはありますが、…」。`BigIntegr b = null;` は今までどおり「型 BigIntegr が見つかりません（クラス名のつづりを確かめてください）」
2. `"abc".codePointAt(0)` は「String の codePointAt(…) は Java にはありますが、…」。`"abc".lenght()` は「String に lenght(…) はありません（つづりを確かめてください）」。例外・`enum`・自作のクラスの値は、継いでいる組み込みのクラスの表で引く：`e.printStackTrace()` は「ArithmeticException の printStackTrace(…) は Java にはありますが、…」、`e.getMesage()` は今までどおり「メソッド getMesage はありません」
3. `System.err` は「System.err は Java にはありますが、…」。`Sytem.out` は今までどおり「「Sytem」という変数は宣言されていません」
4. `import com.example.Foo;` の `Foo` は「…まだ対応していないだけかもしれません」
5. `java.util.concurrent.Executors.newFixedThreadPool(1)` は動く（前は「「java」という変数は宣言されていません」）

## まだ扱わないもの

- 入れ子のクラス（`Thread.State`）は「型 State が見つかりません」のまま
- よく使うのに未対応と分かったもの（`System.err`・`System.nanoTime`・`System.exit`・`Collections.emptyList`・`Function.identity`・`StringBuffer`・`BigInteger`・`BigDecimal`・`LocalDate`・`CharSequence`・`BufferedReader`・`Stream.takeWhile`・`printStackTrace` など）は、次に対応する候補
