# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-30。0.1.18 と JS のエンジンのタグ上げ（`multilang-lezer-2026.12.29`）まで push 済み・CI 成功。台帳 XR-077（一時ファイルの残り）を直して push 済み・CI 成功。**0.1.19〜0.1.21 は公開まで済み。進行中：0.1.22（直していなかった違いの直し。コミットしていない）**）

### 進行中：0.1.22（2026-12-31、田中さん「直していない違いも直してください」。コミットしていない・push していない）

- **直したもの**（`src/engine/check.js`・`parse.js`・`interpreter.js`・`values.js`）：
  - `AbstractMap.SimpleEntry`・`SimpleImmutableEntry` を `Map.Entry` の下の別々の型にした（[ADR-039](adr/ADR-039-simple-entry.md) の決定を直した。文面の型の名前が本物と同じ `SimpleEntry<String,Integer>`。`Map.Entry`・`SimpleImmutableEntry` の値を `SimpleEntry` の変数に入れる・キャスト・`==` は誤り）
  - `final` かどうかを変数ごとに持つ（`Locals` の `info` の `final`）：`final` の引数・`catch (final …)`・拡張 `for` の `final` の変数への代入を誤りにする。別のブロックの同じ名前の変数を誤って止めない（どちらも調べる途中で見つけた）
  - 内側のループの中の `final` への代入で外のループへ戻る形の文面を `javac` に合わせた（`might already have been assigned`）
  - 上限がラッパー型のキャプチャ・型パラメータの値の計算（`V<? extends Integer>` の `v.get() + 1`・`int k = v.get();`。`boxView`・`unboxType`）
- **テスト**：`tests/cases/` に 3 本（`simple_entry_types`・`capture_arithmetic`・`final_scopes`）、`tests/compile-errors/` に 19 本（`final_*`・`blank_final_{continue_outer,inner_break,inner_loop}`・`simple_entry_*`・`capture_*`）、`tests/adr-examples.test.js` の「ADR-039 例 4」。直す前のコードで 17 本が失敗することを確かめた。`scripts/mutation-check.mjs` に 7 通り。版 0.1.22・文書（ADR-039・CLAUDE.md・`docs/library*.md`・`docs/development-plan.md`）
- **1 回目の確認**：`coverage:check` とわざと壊す確認（mutation）が落ちた。原因は 1 つ：元からある壊し方「final の変数への再代入を見逃す」が指す行（`finals.has(name)`）を今回書き換えていた。`scripts/mutation-check.mjs` の指す先を `if (fin) throw err(` に直し、`tests/harness.test.js` は通った（42 件）。`test:dom` が終わったら、落ちた 2 つを流し直す
- **まだ**：3 つの確認（結果は scratchpad の `cov.log`・`dom.log`・`mut.log`・`done.log`）→ `test:alone` → コミット → push → CI の build → `node scripts/build-lib.mjs --release` → Release `java-interpreter-v0.1.22` → 公開 → 公開版のハッシュの確かめ。**許可（2026-12-31、田中さん）**：確認が通ったら 0.1.22 も公開まで進めてよい
- 分かったこと（直していない）：キャプチャの値の `switch`（`switch (v.get())`）を javac は誤りにするが通る、`Map<String>` など組み込みの総称の型の型引数の数を調べていない、`SimpleEntry<…> h = Map.entry(…)` の文面が javac の推論の文面と違う

### 0.1.19〜0.1.21（2026-12-30。公開まで済み。台帳 XR-082・XR-085 の Java の分、`AbstractMap.SimpleEntry`、`Map.Entry.comparingByKey()` の知らせ）

- **コミット・Release・公開**：0.1.19 は `86fb8e4`・公開 run 52753964966、0.1.20 は `aeef0a2`・`b13e99c`（CI の遅い機械で落ちた題材 `threads_latch` の直し）・公開 run 52770392283、0.1.21 は `7bab871`・公開 run 52774151699。どれも Release `java-interpreter-v0.1.x` があり、公開版は Release の配布物と同じハッシュ
- **台帳**：XR-082 を `done`、XR-085 に Java の分が済んだと追記（agentic-coding-notes `661fae7`・`fcb7475`。push 済み）。XR-085 は CppVisualizer の分が残るので `open`
- **依頼元への返事**：送れていない（Visualizers-papers のセッションが一覧にない）。内容は台帳の XR-082・XR-085 に書いた
- **注意**：2026-12-30 は、同じ機械で PyVisualizer のセッションがわざと壊す確認（mutation）を流していてメモリが足りず、このセッションが 2 回切れた。重い確認は、ほかのセッションと重ならないときに流す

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
7. タグ上げ（`multilang-lezer-2026.12.29`）・XR-077 の Java の分：済み（CI run 52545229154 成功。公開中のサイトに残っていた 1 個も消えた）
8. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に
9. **候補（急がない。2026-12-30、田中さん）**：`Map.Entry.comparingByKey()`・`comparingByValue()` に対応する（今は「まだ対応していません」と知らせる。0.1.21）。引数なしの 2 つと、比べ方を渡す形（`comparingByValue(Comparator.reverseOrder())`）を一緒に。`entrySet().stream().sorted(Map.Entry.comparingByValue())` は開発でときどき使う形。次に Java の扱う範囲を広げるときに

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 台帳の例は自作なのでテストに使える。Rosetta Code のソース（GFDL）は写さない。`../Visualizers-papers/evaluation/unseen` は見ない
