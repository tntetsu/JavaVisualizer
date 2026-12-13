# ADR-027: ラベルつきの break・continue（`break outer;`・`continue outer;`）

- ステータス: 採用（2026-12-13、田中さん「ラベルつきの break／continue も進めてください」）
- 日付: 2026-12-13
- 台帳: なし（agentic-coding-notes のセッションからの知らせ：比較表で Java に残る ✗ はこれだけ。2026-12-12 の方針で、開発でときどき使うものは扱う側に数える）

## 背景

いままで、ラベル（`outer:`）を書くと「ラベル付きの文はまだ対応していません」、`break outer;` を書くと「ラベル付きの break・continue はまだ対応していません」で止めていた。

入れ子のループを一度に抜ける `break outer;` と、外側のループの次の回へ進む `continue outer;` は、授業ではまれだが、表や 2 次元配列を探す開発のコードでときどき使う。Go（`break Loop`）・JavaScript（`break outer`）・Rust（`break 'outer`）の版はもう動いており、比較表で Java だけが ✗ だった。

### 本物（OpenJDK 21）で確かめたこと

- `break L;` は、ラベル `L` の付いた文の後へ抜ける。`L` はループのほか、ブロック・`if` などどの文にも付けられる（`L: { … break L; … }`）
- `continue L;` は、`L` の付いたループの次の回へ進む（`for` なら更新の式を実行してから条件へ）。ループでない文のラベルには使えない
- `a: b: for (…)` の外側の `a` は、ループではなく「ラベル付きの文 `b: …`」に付いているので、`continue a;` は `not a loop label: a`
- `switch` の中の `break L;`・`continue L;` は、`switch` ではなく外側のループに効く。`finally` は通る
- ラムダ式の本体の中から、外側のラベルは見えない

javac の誤りの文面：

| 書いたもの | javac |
|---|---|
| 囲む文にないラベルへの `break foo;` | `undefined label: foo` |
| ブロックに付けたラベルへの `continue blk;` | `not a loop label: blk` |
| 外側と同じ名前のラベルを、入れ子の文に付ける | `label outer already in use` |
| ラムダ式の中から外側のラベルへ `break outer;` | `undefined label: outer` |
| `L: while (true) { … break L; }` の後の文 | 届く（エラーにならない） |
| `break L;` の直後の文 | `unreachable statement` |

## 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-027 例 1〜4」（直す前のコードで 4 つとも失敗することを確かめた）。

1. **入れ子のループを一度に抜ける**：2 次元配列から 2 を探し、見つけたら `break search;` するプログラムは `1` を出す。「人」のステップは、`found = r * 10 + c;` の代入の次に、ループの後の `System.out.println(found);` で止まる（内側・外側のループの条件では止まらない）。実行トレース・制御フローなどのビューに、ラベルのための新しい行や箱は出ない
2. **外側のループの次の回へ**：`rows:` を付けた `for (int i = 0; i < 4; i++)` の中の `for (int j …)` で `if (j > i) continue rows;` すると、外側の `i++` を実行して次の回へ進む（数えた `pairs` は `10`）
3. **ループでない文のラベル・switch の中から**：`block: { x = 1; if (x == 1) break block; x = 2; }` の後の `x` は `1`。`switch` の `case '#': continue scan;`・`case '!': break scan;` は外側の拡張 `for` に効く
4. **誤り**：上の表のとおり、javac と同じ文面のコンパイルエラー（日本語は「ラベル outer が見つかりません（break・continue のラベルは、その文を囲む文に付けたものだけを使えます）」など）

## 決定

- **トレースの形は変えない**：ラベルのための新しいノード型（ESTree の `LabeledStatement`）は作らない。パーサーは、ラベルの付いた文（ループ・ブロックなど）に、列挙されない `labels`（`[{ name, loc }]`。外側のラベルから順）を持たせて、その文をそのまま返す。ラベルは実行の途中の状態を持たないので、イベントにする意味がなく、新しいノード型を足すと画面のノードの分類（ADR-003）・言語プロファイル・インタープリター単体の「ノードの種類」の表をすべて直すことになる。`BreakStatement`・`ContinueStatement` のノードは、もとから持っていた `label` にラベルの名前を入れる（ラベルなしは `null` のまま）
- **評価器**：ラベルつきの `break`・`continue` は、ラベルの名前を持った合図（`BreakSignal`・`ContinueSignal`）を返す。ループは、ラベルなしの合図と、自分のラベルの合図だけを受け止め、ほかのラベルの合図は外へ渡す（`loopControl`）。`switch` も同じ。ループでない文は、記録の `exit` の後に、自分のラベルへの `break` を受け止める。ラベルなしの合図は今までと同じ物（画面・トレースは変わらない）
- **静的な検査**：上の 3 つの誤りを javac と同じ文面で出す（`check.js` の `checkLabels`）。「最後まで進めるか」（`missing return statement`・`unreachable statement`）と確実な代入（JLS 14.22・16 章）は、ラベルつきの `break` がその文を抜けることを数える（`hasBreak` がラベルを見る）。ラベルの付いた文の中の `break L;` の後の確実な代入は、ほかの `break` と同じく、ゆるめ（そこで入りうる変数は入っているものとして扱う）
- **インタープリター単体**：トレースの形は同じ。Known Limitations の「ラベル付きの文」の例を外した（次の版で入る）

## 確かめ方

- `tests/cases/labels.java`：入れ子の `for`・`while`・`do`・拡張 `for`（配列・リスト・自作の `Iterable`）・`switch` の中・ブロックと `if` のラベル・`a: b:` の入れ子・`finally` を通る抜け方・メソッドの中の `return` を、本物と出力・変数の状態の変化で比べる
- `tests/compile-errors/label_*.java`：7 本（ないラベル・ループでないラベル・`a: b:` の `a`・同じ名前・ラムダ式の中・`break L;` の後の到達できない文・抜けられるループの後の `missing return statement`）を javac と比べる
- 例 1〜4 を `tests/adr-examples.test.js` に。test:dom で、ラベルのないプログラムの画面が変わらないことを確かめる
