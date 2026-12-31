# ADR-039: `AbstractMap.SimpleEntry`（キーと値の組）

- ステータス: 採用（2026-12-30、田中さん「SimpleEntry は次の版で対応してください」）
- 日付: 2026-12-30
- 台帳: XR-085（まだ対応していない書き方を、書き間違いのように知らせる所の残り。Java の分）

## 背景

2 つの値を 1 つにまとめて返す・リストに入れるとき、`record` のない書き方では `new AbstractMap.SimpleEntry<>(キー, 値)` をよく使う（開発でときどき使う書き方。評価の測り直しでも止まっていた）。0.1.18 までは `cannot find symbol`、0.1.19 では「まだ対応していません」と知らせていた。

このツールには、もう `Map.Entry` の値がある（`entrySet()` の要素・`Map.entry(k, v)`。ADR-009）。`SimpleEntry` は、同じ「キーと値の組」で、マップの外で作れて値を書き換えられるものなので、同じ作りに種類を 1 つ足す。

### 本物（OpenJDK 21）で確かめたこと

- `new AbstractMap.SimpleEntry<>(k, v)` と `new AbstractMap.SimpleEntry<>(組)`（写し）の 2 つの形。キー・値は `null` でもよい（`Map.entry` は `NullPointerException`）
- `toString()` は `a=1`、`equals` はどの `Map.Entry` とも中身で比べる（`Map.entry("a", 1)` とも等しい）、`hashCode()` はキーと値のハッシュの排他的論理和（`null` は 0）
- `setValue(v)` は前の値を返す。`SimpleImmutableEntry` の `setValue` は `UnsupportedOperationException`（メッセージなし）
- `getClass().getName()` は `java.util.AbstractMap$SimpleEntry`
- import がないときの `javac` の文面は `package AbstractMap does not exist`。引数の数が合わない `<>` は `cannot infer type arguments for SimpleEntry<>`、型引数を書いて型が合わないときは `no suitable constructor found for SimpleEntry(String,String)`

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-039 例 1〜4」。本物の Java との突き合わせは `tests/cases/simple_entry.java`（出力と変数の状態）と `tests/compile-errors/simple_entry_*.java`。

1. **変数の見え方**：`AbstractMap.SimpleEntry<String, Integer> e = new AbstractMap.SimpleEntry<>("a", 1);` の `e` は、`key` と `value` の 2 つの欄を持つ物として見える（見出しは `AbstractMap.SimpleEntry`）。`e.setValue(5);` を実行すると `value` が 5 に変わり、同じ物を指す別の変数からも 5 に見える
2. **`Map.Entry` として使える**：`Map.Entry<String, Integer>` の変数・引数・リストの要素に入れられ、`Map.entry("k", 1)` と `equals` で等しい。`SimpleImmutableEntry` の `setValue` は、その行で `UnsupportedOperationException`
3. **誤りの知らせ方**：import がなければ、その行のコンパイルエラー（「AbstractMap を使うには、ファイルの先頭に import java.util.AbstractMap; を書きます」）。`SimpleEntry` とだけ書いたら、`AbstractMap.SimpleEntry` と書くか `import java.util.AbstractMap.SimpleEntry;` を書くように知らせる
4. **`Map.Entry` の下の型**（2026-12-31 に直した）：`AbstractMap.SimpleEntry<String, Integer> e` の変数の型は `SimpleEntry<String,Integer>` と見える。`Map.Entry<String, Integer>` の変数には入れられるが、逆（`Map.Entry` の値を `SimpleEntry` の変数に）と、`SimpleImmutableEntry` の値を `SimpleEntry` の変数に入れるのは、その行のコンパイルエラー（「Entry<String,Integer> の値は SimpleEntry<String,Integer> の変数に入れられません」。英語は `javac` と同じ `incompatible types: Entry<String,Integer> cannot be converted to SimpleEntry<String,Integer>`）。`e instanceof AbstractMap.SimpleEntry` は、`SimpleEntry` で作った組だけ `true`

## 決定

- 型 `AbstractMap.SimpleEntry<K,V>`・`AbstractMap.SimpleImmutableEntry<K,V>` は、`Map.Entry<K,V>` の下の別々の型（型の名前は `SimpleEntry`・`SimpleImmutableEntry`。静的な検査の `COLL_SUPER`）。変数の型の表示は `SimpleEntry<String,Integer>`。**2026-12-31 に決め直した**：0.1.20・0.1.21 では `Map.Entry<K,V>` として読んでいた（パーサーが型の名前を `Entry` に置き換えた）ので、誤りの文面の型の名前が本物と違い、本物では通らない代入（`Map.Entry` の値・`SimpleImmutableEntry` の値を `SimpleEntry` の変数に）とキャスト・`==` が通っていた。オーバーロード（`f(Map.Entry)` と `f(AbstractMap.SimpleEntry)`）・`instanceof`・キャストは、値の種類の印で選ぶ
- 値は `Map.Entry` と同じ形（`key`・`value`）に、種類の印（`SimpleEntry` か `SimpleImmutableEntry` か）を足す。画面の見出しと `getClass()` の名前に使う
- 書き方は 3 つ：`AbstractMap.SimpleEntry`（`import java.util.AbstractMap;` か `java.util.*`）、`java.util.AbstractMap.SimpleEntry`（import なし）、`SimpleEntry`（`import java.util.AbstractMap.SimpleEntry;`）
- JSON の形は `Map.Entry` と同じ `{"type": "entry", "key": ..., "value": ...}`（約束した形は変えない）
- 完全な名前の `java.util.Map.Entry<K,V>` も読めるようにした（元は `Map` の import を求めて止まっていた）
- 0.1.23（2026-12-31）：型引数の数の誤り（`AbstractMap.SimpleEntry<String>`）を誤りにする（組み込みの総称の型すべて。本物の JDK から作った表 `known-names.js` の `ARITY`）。import なしの `SimpleEntry` は、ほかの所で `AbstractMap.SimpleEntry` と書いていても誤り（パーサーが書いた場所を `bareNested` に残し、静的な検査が調べる）

## まだ扱わないもの

- `SimpleEntry` を継ぐクラス（`class P extends AbstractMap.SimpleEntry<…>`）。「まだ対応していません」と知らせる
- `Map.Entry.comparingByKey()`・`comparingByValue()`（0.1.21 から「まだ対応していません」と知らせる。ADR-034 の例 7）
