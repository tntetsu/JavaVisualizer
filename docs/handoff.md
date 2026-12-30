# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-30。0.1.18 と JS のエンジンのタグ上げ（`multilang-lezer-2026.12.29`）まで push 済み・CI 成功。台帳 XR-077（一時ファイルの残り）を直して push 済み・CI 成功。**0.1.19（台帳 XR-082・XR-085 の Java の分）は公開まで済み。進行中：0.1.20（`AbstractMap.SimpleEntry`。コミット済み、公開の途中）**）

### 進行中：0.1.20（`AbstractMap.SimpleEntry`。[ADR-039](adr/ADR-039-simple-entry.md)。田中さん「SimpleEntry は次の版で対応してください」）

- **コミットしたもの**：`src/engine/parse.js`（`simpleEntryOf`。型の名前を `Entry` に）・`check.js`（`new` の検査・import の検査）・`maps.js`（`simpleEntry`）・`interpreter.js`（`new`・`getClass()` の名前・`missingSuper`）・`values.js`（記録の写しで種類の印を保つ）・`src/lang/java.js`（見出し `AbstractMap.SimpleEntry`）・`tests/tools/TraceStates.java`・テスト（`tests/cases/simple_entry.java`・`tests/compile-errors/simple_entry_*.java`・`tests/adr-examples.test.js` の「ADR-039 例 1〜3」）・`scripts/mutation-check.mjs`（5 通り足した）・ADR-039・写しの文書（印を ADR-039 に）・版 0.1.20
- **確認**：`coverage:check` は理由のない行 0（行 99.7%・分岐 94.4%）、`test:dom` は 35 本・2485 件が変更前と同じ、わざと壊す確認（mutation）は変わった 98 通りをすべて検出、`test:alone` 通過。0.1.19 とのトレースの比べは 177 本すべて同じ
- **許可（2026-12-30、田中さん）**：確認が通ったら 0.1.20 を公開まで進めてよい（push は文書の直し `290efad` も一緒）。台帳 XR-085 への追記のコミットと push も進めてよい
- **push した**：`aeef0a2`（0.1.20。文書の直し `290efad` も一緒）。**CI run 52766141233 の build が落ちた**（Release・公開はしていない）
  - 落ちたのは 1 件：`tests/cases/threads_latch.java` の変数の状態の比較。本物の Java の側が、CI の遅い機械で途中の `CountDownLatch(1)` を見た（ワーカーが 100・200・300 ミリ秒後に数を減らすのに、JDI で止めながら動く main が `await` に着くまでに 200 ミリ秒以上かかった）。エンジンの誤りではない。今回 `TraceStates.java` を変えたので本物の結果のキャッシュが作り直され、表に出た
  - 直し（作業ツリー。コミットしていない）：眠る時間を `Thread.sleep(2000 + 300 * id)` に（最初の `countDown` まで 2 秒。後から始めるスレッドほど長く眠るので、始める間隔のずれは余裕を増やす向き）。負荷（`yes` を 6 つ）をかけて本物の `TraceStates` を 5 回流し、変数の状態の列が 5 回とも同じことを確かめた（JDI の下での出力の順は変わりうるが、比べていない。ふつうの `java` の出力は同じ）
- **まだ**：`coverage:check`・`mutation:check` を流し直している（結果は scratchpad の `cov.log`・`mut.log`）→ `test:alone` → 直しをコミット → push → CI の build → Release `java-interpreter-v0.1.20`（Release は直しのコミットから作る）→ 公開 → 公開版の確かめ → 台帳 XR-085 に追記して push
- 分かったこと（直していない）：`Map.Entry.comparingByKey()`・`comparingByValue()` は「Map に Entry はありません」と出る（未対応の知らせになっていない）

### 0.1.19（2026-12-30。台帳 XR-082・XR-085。Visualizers-papers のセッションの依頼。公開まで済み）

- **直したもの**：`src/engine/builtins.js`・`check.js`・`collections.js`・`interpreter.js`・`values.js`
  - XR-082 のエラーなしで違うもの：`new String(char[])`・`new String(char[], 始まり, 個数)`・`String.valueOf(char[], 始まり, 個数)`・`StringBuilder` の `append(char[])`／`append(char[], 始まり, 個数)`／`insert(位置, char[])`（`values.js` の `isCharArray`・`charsText`・`charsRange`）。`Integer.toHexString('Z')` など `Integer` の static メソッドに char
  - 同じ原因で見つけて直したもの（どれもエラーなしで違った）：`Character.isLetter(90)` など int（コードポイント）を渡す形（`toUpperCase(int)` は int を返す）、`Arrays.fill(double[], int)`（要素の型に広げる）、リストの `get`・`set`・`remove`・位置つきの `add` の位置に char、文字列・`StringBuilder` の位置の引数に char、`new StringBuilder('Z')`（容量）、`Random` の種・上限・コレクションの容量に char
  - XR-082 の正しいのに止まるもの：初期化子のない `final`（`check.js` の `checkBlankFinals`。2 回入れる・ループの中で入れるは javac と同じ文面の誤り）、`default` が `throw` の `switch` の後の変数、ラムダ式の中で値を入れる前の変数を使う誤り、`V<?>`・`V<? extends Number>`（`satisfiesBound`）、`? extends Object` のキャプチャの上限、`interface R<F> extends Function<R<F>, F>` へのラムダ式と `apply` の呼び出し（`fiDescriptor`・`callTypeInner`）
  - XR-085：`new AbstractMap.SimpleEntry<>(…)`・`implements LongSupplier`・`extends LinkedList<T>` は「まだ対応していません」と知らせる（`check.js` の `NESTED_JDK`・`interpreter.js` の `missingSuper`）。**`AbstractMap.SimpleEntry` は次の版（0.1.20）で対応する（2026-12-30、田中さんが決めた。`new AbstractMap.SimpleEntry<>(k, v)` を `Map.Entry` として動かす）**。`LongSupplier` の実装・コレクションの継承は、知らせるだけのまま
- **テスト**：足した（`tests/cases/char_array_strings.java`・`blank_final_paths.java`・`wildcard_bounded_class.java`、`tests/compile-errors/` の `blank_final_*`・`lambda_uses_unassigned`・`switch_default_no_assign`・`wildcard_*out_of_bounds`、`tests/adr-examples.test.js` の「ADR-034 例 6」）。関係するテスト 1371 件は通過。版を 0.1.19 にした（`src/lib/version.js`・README・`docs/library*.md`・`lib/example.html`）。`docs/development-plan.md` に経緯を 1 段落足した（新しい ADR はない）
- **確認**：`coverage:check` は理由のない行 0（行 99.7%・分岐 94.3%）、`test:dom` は 35 本・2485 件が変更前と同じ、わざと壊す確認（mutation）は変わった 84 通りをすべて検出、`test:alone` 通過。0.1.18 とのトレースの比べ（`scripts/compare-traces.mjs`）は 174 本すべて同じ
- **コミット・push・Release・公開（田中さんの許可で）**：`86fb8e4`（0.1.19）を push、CI run 52753377544 の build 成功、Release `java-interpreter-v0.1.19`、公開 run 52753964966 は build・deploy とも成功。公開版の `lib/java-interpreter-0.1.19.js` が Release と同じ、最新（`java-interpreter.js`）も 0.1.19。XR-077 の残り（公開中の `_shot-6315-0.json`）も消えた（404）
- **台帳**：XR-082 を `done`、XR-085 に Java の分が済んだと追記（agentic-coding-notes `661fae7`。push 済み）
- **依頼元への返事**：送れなかった（依頼元の Visualizers-papers のセッションが、もう一覧にない）。内容は台帳の XR-082・XR-085 に書いた
- **コミットしたが push していないもの**：`docs/library.md`・`docs/library.en.md` の「変更の記録」の直し（`86fb8e4` で、版の番号の置き換えが 0.1.18 の行と「0.1.18 から」まで 0.1.19 に変えていた。0.1.18 に戻し、0.1.19 の行を足した）と、この引継ぎ。文書だけなので、次の作業のコミットと一緒に出す（push は確認を取る）。**版の番号を置き換えるときは、変更の記録の行を巻き込まないよう、置き換えた後の差分を読む**
- **次**：0.1.20 で `AbstractMap.SimpleEntry`（田中さんが決めた。`new AbstractMap.SimpleEntry<>(k, v)` を `Map.Entry` として動かす。`getKey`・`getValue`・`setValue`・`toString`（`a=1`）・`equals`・`hashCode`、変数の状態の比較（`TraceStates.java`）、`known-names` の `OWN`、ADR）
- **注意**：この日、同じ機械で PyVisualizer のセッションがわざと壊す確認（mutation）を流していてメモリが足りず、このセッションが 2 回切れた。重い確認は、ほかのセッションと重ならないときに 1 つずつ流す
- 分かったこと（直していない）：ラベルつきの `continue` で外のループに戻る道で final に入れると、javac は `might already have been assigned`、こちらは `might be assigned in loop`（どちらも誤りにはなる）。`for (final String s : a) { s = "x"; }` を誤りにしない（元から）。キャプチャの値の四則（`V<? extends Integer>` の `v.get() + 1`）が誤りになる（元から）

### 今の状態

- **許可**：下の「次にやること」の 1〜6 は、どれも田中さんから、確認が通ったら push・Release・公開まで進める許可をもらっている（XR-074 は台帳の push も）。1 版ずつ、公開版を確かめてから次へ。確認が落ちた・意図しない違いが出たときは、止めて知らせる
- **0.1.9**（`6cd5498`。`@Override`・二重の宣言の検査・`getClass()`。[ADR-029](adr/ADR-029-override-and-getclass.md)）：CI run 52422410615 の build 成功、Release `java-interpreter-v0.1.9`、公開 run 52423140335 は build・deploy とも成功。公開版の `lib/java-interpreter-0.1.9.js` が Release と同じ、最新も 0.1.9
  - 一緒に直した元からの誤り：継いだメソッドの受け手なしの呼び出し、`super.toString()` が止まらない、`hashCode()` を書き換えたときの `println`、`compareTo(Object)` だけの `Comparable<C>`、2 段に継いだ例外の `super(m)` の直後の外側の `this`
- **0.1.10**（`6ad468a`。クラスリテラル・`java.util.Objects`。[ADR-030](adr/ADR-030-class-literals-and-objects.md)）：CI run 52425756447 の build 成功、Release `java-interpreter-v0.1.10`、公開 run 52426070884 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.10
- **0.1.11**（`79a4f9d`。ラムダ式のキャスト・`Iterable` へのラムダ式。[ADR-031](adr/ADR-031-lambda-value-types.md)）：CI run 52427338462 の build 成功、Release `java-interpreter-v0.1.11`、公開 run 52427721848 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.11
- **0.1.12**（`df33b05`。総称メソッドの型引数を代入先から決める。[ADR-032](adr/ADR-032-target-typing.md)）：CI run 52430257824 の build 成功、Release `java-interpreter-v0.1.12`、公開 run 52430512670 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.12。一緒に直した元からの誤り：`List<Number> x = List.of(1, 2.5);`・`Comparable<String> c = "a";` がコンパイルエラーになる
- **0.1.13**（`cb48676`。`T extends List<…>` の値のメソッド。[ADR-033](adr/ADR-033-bounded-by-library-types.md)）：いつもの確認は全部通過、コミット・push 済み。CI run 52432817048 の build 成功、Release `java-interpreter-v0.1.13`、公開 run 52433212926 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.13
- **0.1.14**（XR-074。[ADR-034](adr/ADR-034-unsupported-names.md)。[Python の ADR-051](../../PyVisualizer/docs/adr/ADR-051-unsupported-names.md) とそろえた文面）：`e.printStackTrace()` など継いだメソッドも知らせる。いつもの確認は全部通過、0.1.13 とのトレースの比べも 314 件同じ。`a67e727`。CI run 52435059472 の build 成功、Release `java-interpreter-v0.1.14`、公開 run 52435423098 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.14。台帳は `8dc7bcd` で push 済み（CppVisualizer の分が残るので `open` のまま）
- **0.1.15**（`b4ad438`。初期化ブロック・`import static`。[ADR-035](adr/ADR-035-initializer-blocks-and-static-import.md)）：CI run 52439401077 の build 成功、Release `java-interpreter-v0.1.15`、公開 run 52440017065 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.15。一緒に直した元からの誤り：フィールドの初期化子が、同じ名前のコンストラクタの引数を読む。台帳 XR-075・XR-074 への追記は `70167f8` で push 済み
- **0.1.16**（`0f1dd8e`。メソッドの中のクラス・`new ArrayList<>() {{ add(1); }}`。[ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)）：CI run 52465305326 の build 成功、Release `java-interpreter-v0.1.16`、公開 run 52472426285 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.16。台帳 XR-075 への追記は `653dd15` で push 済み。一緒に直した元からの誤り：自作の `Comparable`・`enum` の配列が `Arrays.sort(配列)` で並ばない、`run()` のない `extends Thread` がコンパイルエラーになる
- **0.1.17**（`68e7c11`。`BigInteger`・`==` の型の検査。[ADR-037](adr/ADR-037-big-integer.md)）：CI run 52479138212 の build 成功、Release `java-interpreter-v0.1.17`、公開 run 52480043096 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.17。台帳 XR-075 への追記は `72a04c4` で push 済み
- **0.1.18**（`451aff3`。日付と時刻。[ADR-038](adr/ADR-038-dates-and-times.md)）：いつもの確認は全部通過、0.1.17 とのトレースの比べも 338 件同じ。CI run 52510456484 の build 成功、Release `java-interpreter-v0.1.18`、公開 run 52511860892 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.18。台帳 XR-075 への追記は `b9fce70` で push 済み。一緒に直した元からの誤り：`List.of(配列)` が配列 1 つのリストになる、`enum` の `case` の書き間違いを見逃す、`TreeMap::new` を渡す `groupingBy`・`toMap`
- **タグの上げ（2026-12-29）＝ コミット `58e4b16`・push 済み（依頼元のセッションが push した。CI run 52545229154 成功）・台帳 XR-037 の 1 行は `f2dd472`（push しない）・依頼元に返事済み**：JS のエンジンだけを `multilang-lezer-2026.12.29`（d7512db。台帳 XR-073）に上げた（JSInterpreter の feature/js-lezer のセッション「XR-073 Lezer版 JS アロー関数の改行処理」の依頼。CLAUDE.md の「タグを上げる依頼」の決まりの範囲）。共通コア（`.12.15`）・画面（`multilang-2026.12.12`）はそのまま。書き換えたのは `.github/workflows/deploy.yml` の `INTERP_LEZER_REF` と CLAUDE.md のタグの一覧
  - 確かめたこと：新旧のタグの JS のエンジンで、依頼に書かれた振る舞いの変化（本文が `{ }` のアロー関数の後の改行で文を終える・同じ行の `x => { }(1)` は構文エラー・`**`／`&&`／`...` の Unexpected token の文面が字句の全体・続けて読むのが正しい形は同じ）。Java のサイトの 79 ファイルは新旧のエンジンで同じ（JS のエンジンは Java のサイトに入らない。test:dom は流していない）。タグだけの作業ツリーで CI と同じ手順（`npm ci`・`build:interp`・`coverage:check`・ビルド）が通る。わざと壊す確認（mutation）は CI の 2 通り
  - push は依頼元のセッションが行った（このセッションではしていない）。CI run 52545229154 は build 成功。公開はしていない（表示は変わらない）。台帳 XR-037 の 1 行はコミットだけ（push しない）
  - 依頼元に知らせたこと（JS の側。Java には関係しない）：`const a = ** 2;` は新旧どちらのエンジンでも `ReferenceError: ** 2; is not defined`（本物の Node は `SyntaxError: Unexpected token '**'`）
- **台帳 XR-077（画面のテスト・撮影の一時ファイル `web/samples/_shot-<pid>-<n>.json` が残り、公開の成果物にも載る）＝ 直してコミットした（`cdb6b55`。台帳の行は agentic-coding-notes `4afc58b`。依頼元に返事済み。どちらも田中さんの許可で push 済み。CI run 52651130779 の build 成功）**（PyVisualizer のセッション「_shot の一時ファイル残留」の依頼。PyVisualizer 8e57363 と同じ形）
  - 直したもの：`scripts/lib/java-page.mjs`（`close()` とプロセスの終わりに消す）、`scripts/build.mjs` の `removeStaleShots`（置いたプロセスがもう動いていない分を、ビルドの始めに消す）、`tests/ui-deep-recursion.test.js` の 2 つ目のテスト（直す前は失敗、直した後は通る）。手元に残っていた 153 個は消えた
  - 一緒に：Cpp-HAR-044 を読み、「理由のない行」の読み方の決まりだけを `docs/harness/README.md` に写して印を上げた
  - 確認：`coverage:check` は理由のない行 0（13590/13635）、`test:dom` は 35 本・2485 件同じ、わざと壊す確認（mutation）は変わった 2 通りを検出、`test:alone` 通過。流した後の `_shot-*.json` は 0 個
  - 公開中のサイトに載っている 1 個（`_shot-6315-0.json`）は、次の公開で消える
- コミットしていない変更：コミットの番号を書いたこの引継ぎの更新だけ（次の作業のコミットと一緒に出す）
  - 分かったこと（直していない）：`if (o instanceof String x) …;` の `x` は、`if` の後もそのブロックの終わりまで見える（ADR-008 で決めたゆるめの扱い）。変数の状態の比較の道具（JDI）は、ライブラリが `Main::size` のようなメソッド参照を呼ぶと、1 回の呼び出しを 2 回記録する（こちらは 1 回で正しい。題材はラムダ式で書く）
- Release の手順：`node scripts/build-lib.mjs --release`（作業ツリーがきれいなとき）→ `gh release create` → `gh workflow run deploy.yml --ref main`

### 次にやること

1. **0.1.13**：済み
2. **0.1.14・台帳 XR-074 の Java の分**：済み
3. 0.1.9〜0.1.14 のまとめの報告：済み（2026-12-29 の応答）
4. **0.1.15・台帳 XR-075 の追記**：済み
5. **0.1.16〜0.1.18・台帳 XR-075 の追記**：済み。0.1.15〜0.1.18 のまとめの報告も済み（2026-12-29 の応答）
6. その次は決まっていない（`BigDecimal` はほかの言語に相当するものがないので見送り）
7. タグ上げ（`multilang-lezer-2026.12.29`）：済み（CI run 52545229154 成功）
8. XR-077 の Java の分：済み（公開中のサイトの 1 個は、次の公開で消える）
9. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 台帳の例は自作なのでテストに使える。Rosetta Code のソース（GFDL）は写さない。`../Visualizers-papers/evaluation/unseen` は見ない
