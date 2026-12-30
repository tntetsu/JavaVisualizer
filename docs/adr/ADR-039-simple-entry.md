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

例は `tests/adr-examples.test.js` の「ADR-039 例 1〜3」。本物の Java との突き合わせは `tests/cases/simple_entry.java`（出力と変数の状態）と `tests/compile-errors/simple_entry_*.java`。

1. **変数の見え方**：`AbstractMap.SimpleEntry<String, Integer> e = new AbstractMap.SimpleEntry<>("a", 1);` の `e` は、`key` と `value` の 2 つの欄を持つ物として見える（見出しは `AbstractMap.SimpleEntry`）。`e.setValue(5);` を実行すると `value` が 5 に変わり、同じ物を指す別の変数からも 5 に見える
2. **`Map.Entry` として使える**：`Map.Entry<String, Integer>` の変数・引数・リストの要素に入れられ、`Map.entry("k", 1)` と `equals` で等しい。`SimpleImmutableEntry` の `setValue` は、その行で `UnsupportedOperationException`
3. **誤りの知らせ方**：import がなければ、その行のコンパイルエラー（「AbstractMap を使うには、ファイルの先頭に import java.util.AbstractMap; を書きます」）。`SimpleEntry` とだけ書いたら、`AbstractMap.SimpleEntry` と書くか `import java.util.AbstractMap.SimpleEntry;` を書くように知らせる

## 決定

- 型 `AbstractMap.SimpleEntry<K,V>`・`AbstractMap.SimpleImmutableEntry<K,V>` は、`Map.Entry<K,V>` として読む（パーサーが型の名前を置き換える）。変数の型の表示は `Entry<String,Integer>` になる
- 値は `Map.Entry` と同じ形（`key`・`value`）に、種類の印（`SimpleEntry` か `SimpleImmutableEntry` か）を足す。画面の見出しと `getClass()` の名前に使う
- 書き方は 3 つ：`AbstractMap.SimpleEntry`（`import java.util.AbstractMap;` か `java.util.*`）、`java.util.AbstractMap.SimpleEntry`（import なし）、`SimpleEntry`（`import java.util.AbstractMap.SimpleEntry;`）
- JSON の形は `Map.Entry` と同じ `{"type": "entry", "key": ..., "value": ...}`（約束した形は変えない）
- 完全な名前の `java.util.Map.Entry<K,V>` も読めるようにした（元は `Map` の import を求めて止まっていた）

## まだ扱わないもの

- 型が合わないときの文面の型の名前は `Entry<String,Integer>`（本物は `SimpleEntry<String,Integer>`）
- `SimpleEntry` を継ぐクラス（`class P extends AbstractMap.SimpleEntry<…>`）。「まだ対応していません」と知らせる
- `Map.Entry.comparingByKey()`・`comparingByValue()`（今は「Map に Entry はありません」と出る。知らせ方は直していない）
