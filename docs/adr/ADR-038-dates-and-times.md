# ADR-038: 日付と時刻（`LocalDate`・`LocalTime`・`LocalDateTime`・`Period`・`Duration`）

- ステータス: 採用（2026-12-29、田中さん「LocalDate の実装まで進めてください」「他の言語でもサポートしていればそれを参考にやってください」。範囲はこの ADR で決めた）
- 日付: 2026-12-29
- 台帳: XR-075（開発に使っていない題材でよく止まった未対応のうち、Java の分の続き）
- 参考: PyVisualizer の [ADR-046](../../../PyVisualizer/docs/adr/ADR-046-datetime-time.md)（`datetime`）

## 背景

締め切りまでの日数、曜日、年齢、予定の並べ替えなどの題材は、`java.time` で書く。Python 版は `datetime` の `date`・`time`・`datetime`・`timedelta` を扱っていて、Java 版でも同じ範囲（日付・時刻・その 2 つを合わせたもの・差・書式）を扱う。

確かめる中で、元からの誤りが 4 つ見つかったので一緒に直した（下の例 6・7）。

### 本物（OpenJDK 21）で確かめたこと

- 値は変わらない。`d.plusDays(1);` だけでは `d` は変わらず、`d = d.plusDays(1);` と書く
- 1 月 31 日の 1 か月後は 2 月 28 日（その月にない日は、月の最後の日）
- `LocalDate.parse` は `2026-02-30` を誤りにするが、`DateTimeFormatter.ofPattern("yyyy/MM/dd")` で読む `2026/02/30` は 2 月 28 日になる
- `LocalDate` は `Comparable<ChronoLocalDate>` なので、`<T extends Comparable<T>>` のメソッドには渡せない（コンパイルエラー）。`sort`・`TreeMap`・`Comparator.comparing` には使える
- `new LocalDate(2026, 1, 5)` は `LocalDate(int,int,int) has private access in LocalDate`

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-038 例 1〜7」（直す前のコードで失敗することを確かめた）。

1. **日付の計算**：`LocalDate due = LocalDate.of(2026, 12, 29);` の `due` は `2026-12-29` と 1 語で見える。`due = due.plusDays(3)` で `2027-01-01` に変わる。`ChronoUnit.DAYS.between(a, b)` は日数、`Period.between(a, b)` は `P1M3D` の形
2. **曜日と `switch`**：`switch (due.getDayOfWeek()) { case SATURDAY, SUNDAY -> …` と書ける。`DayOfWeek` は `enum` なので、値は `DayOfWeek.TUESDAY` と見える
3. **時刻と長さ**：`Duration.between(LocalTime.of(9, 30), LocalTime.of(18, 15))` は `PT8H45M`、`toMinutes()` は `525`
4. **ない日付**：`LocalDate.of(2026, 2, 29)` は `DateTimeException: Invalid date 'February 29' as '2026' is not a leap year`。日本語の説明「日付や時刻にできない値です」が付く。`LocalDate.parse("2026/01/05")` は `DateTimeParseException`
5. **`new` や `<` では使えない**：`new LocalDate(2026, 1, 5)` は、その行のコンパイルエラー（「LocalDate.of(…) で作ります」）。`a < b` も誤り（`isBefore` を使う）
6. **`List.of(配列)`**（元からの誤りの直し）：`String[] a = {"x", "y"};` の `List.of(a)` は `[x, y]`（前は、配列 1 つだけのリストになっていた）。`Set.of`・`Stream.of` も同じ
7. **`enum` の `case` の書き間違い**（元からの誤りの直し）：`case GREAN:` は、その行のコンパイルエラー（前は、どこにも当てはまらないまま動いていた）

## 決定

- 日付・時刻・長さの値は、`toString()` と同じ文字の 1 語で見せる（年・月・日の欄のある箱にはしない。`BigInteger` や `enum` と同じ考え）
- 扱うもの：`LocalDate`・`LocalTime`・`LocalDateTime`・`Period`・`Duration`・`DayOfWeek`・`Month`・`ChronoUnit`・`DateTimeFormatter.ofPattern`（年・月・日・曜日・時・分・秒・午前午後の文字）と `ISO_LOCAL_*`。結果・例外の文面・`hashCode()` を、3 万 5 千通りほどの組み合わせで本物と比べる（`tests/time.test.js`）
- `now()` は、使っている機械の今の日付と時刻（実行するたびに変わる）。`Thread.sleep` は本当には待たないが、`now()` には眠った分だけ進んだ時刻が出る
- `DateTimeFormatter` の月と曜日の名前（`MMM`・`E`）は英語にする。本物は、実行する機械の言語で変わる（日本語の環境では `1月`・`月`）
- `LocalDateTime.plus(n, ChronoUnit.HALF_DAYS)` は、`n` が 256 以上のとき半日の `n` 倍にならない。本物（JDK 21）の計算の癖なので、本物に合わせる
- JSON の形は `{"type": "LocalDate", "value": "2026-12-29"}`（`value` は `toString()`。`DateTimeFormatter` は書式の文字列）。`DayOfWeek` などは、自作の `enum` と同じ形

### 一緒に直した元からの誤り

- `List.of(配列)`・`Set.of(配列)`・`Stream.of(配列)`（例 6）
- `enum` の `case` の書き間違い（例 7）
- 入れる先のマップを自分で決める `Collectors.groupingBy(分け方, TreeMap::new, 下流)` が内部のエラーで止まる。`Collectors.toMap(…, TreeMap::new)` は並びが `HashMap` の順になっていた
- `NullPointerException` の文面の、引数の型の名前にパッケージが付いていなかった（`java.util.List`）

## まだ扱わないもの

- 時差のあるもの（`ZonedDateTime`・`Instant`・`ZoneId`）、`TemporalAdjusters`、`YearMonth`、`DayOfWeek.getDisplayName`、`LocalDate.datesUntil`、`Period.parse`・`Duration.parse`。使うと「まだ対応していません」と知らせる
- `DateTimeFormatter.toString()` の本物の形（書式の文字列をそのまま出す）。`hashCode()` は、本物では実行ごとに変わるが、こちらでは同じ書式なら同じ数
