# CLAUDE.md

<!-- 反映済み: ADR-039 -->

このファイルは、Claude Code がこのリポジトリで作業する際のガイドです。

## プロジェクト概要

**JavaVisualizer** は、Java プログラムの実行過程をステップごとに可視化する、プログラミング教育用の Web アプリです。[JSVisualizer](../JSVisualizer)（JavaScript 版。授業で本番稼働中）と [PyVisualizer](../PyVisualizer)（Python 版。2026-11-25 公開）に続く 3 つ目の言語で、同じ画面・同じ 12 種類のビューを使います。

多言語化の全体の計画は [PyVisualizer の docs/multilang-plan.md](../PyVisualizer/docs/multilang-plan.md)（このリポジトリの計画の出発点。4.2 節が Java）。このリポジトリの計画は [docs/development-plan.md](docs/development-plan.md)。

方針の要点：

- **評価器は Java 用に新しく書く**。JS や Python の評価器には変換しない（`int` のあふれ・整数の割り算・`==` と `equals` など、意味が違う）
- **共通化はトレース（実行状態の配列）より上の層で行う**。JSInterpreter の共通コア（`Recorder`・`TraceDebugger`・ステップ操作・TraceEvent の形）と、JSVisualizer の画面（12 種類のビュー・言語プロファイル）を使う
- **実行時の状態はすべて配列に記録する**（オムニシェント・デバッグ。プログラムを最後まで実行してから、ステップ実行で見せる）
- **AST のノード型名は、意味が同じ構文には JS（ESTree）の名前を使い**、Java 固有の構文には新しい型を足す（画面のビューがそのまま使えるようにするため）
- 言語ごとの差（ノードの分類・値の見せ方・エディタ・サンプル・エラーメッセージの英語化）は**言語プロファイル**でフロントエンドに渡す
- パーサーは `@lezer/java` ＋ 自前の AST 変換（構文エラーの説明は自前）

**現在のステータス**（2026-11-30）: **Phase 0〜5 は済み**。https://tntetsu.github.io/JavaVisualizer/ に公開している（**公開はワークフローの手動の実行（workflow_dispatch）だけ**で、main への push ではテストとビルドだけ。手動の実行は、実行する前に確認を取る）。Phase ごとの内容・完了条件・報告書は [docs/development-plan.md](docs/development-plan.md) の 4 節の表（経緯はそちらを正とし、ここには書き足さない）。ハーネス（hooks・印・わざと壊す確認。CppVisualizer の写し）は [docs/harness/](docs/harness/README.md)。今の作業の状態と次にやることは [docs/handoff.md](docs/handoff.md)。どの文書が正で、どれが写しかは [docs/sources-of-truth.md](docs/sources-of-truth.md)。

## 関連リポジトリ

| リポジトリ | 役割 | JavaVisualizer との関係 |
|---|---|---|
| [../JSInterpreter](../JSInterpreter) | JS のインタプリタ | 共通コア `js-interpreter/core` を使う（作業ブランチ `feature/interp-core`、worktree `../JSInterpreter-core`） |
| [../JSVisualizer](../JSVisualizer) | JS 版のサイト（画面とビュー） | 画面を言語プロファイルで共有する（作業ブランチ `feature/multilang`、worktree `../JSVisualizer-multilang`） |
| [../PyVisualizer](../PyVisualizer) | Python 版（同じ構成の先行例） | **手本**。構成・テストの作り方・ADR・文書の書き方をそろえる（下の「PyVisualizer の手本」） |
| [../BhvVisualizer](../BhvVisualizer) | 学習ログの収集・分析（Firebase） | 授業で本番稼働中。学期中は触らない |

## リポジトリ全体の地図

Visualizer のファミリーと、その記事・論文・ノートのリポジトリの一覧・作った順番・依存と参照の関係は、[../agentic-coding-notes/docs/projects-map.md](../agentic-coding-notes/docs/projects-map.md)（非公開）にまとめている。ここには写さず、このリポジトリに要る依存先だけを書く。新しいリポジトリを作ったら、地図に 1 行足す。

**他のリポジトリの参照と更新**（正は地図の同じ名前の節）：他のリポジトリの内容は自由に参照してよい。更新（書き換え・コミット）は田中さんが許可したときだけ行い、push・公開はそのたびに確認を取る。ただし、授業で稼働中の JSVisualizer・JSInterpreter・BhvVisualizer の main は、学期中は許可があっても更新しない（多言語化の変更は `../JSVisualizer-multilang`・`../JSInterpreter-core` に足す）。コード・テスト・CI を変えるときは、そのリポジトリで起動したセッションで行う（別のセッションからでは、そのリポジトリの CLAUDE.md と hooks が効かない）。agentic-coding-notes・作業ブランチの worktree は、ほかのセッションも同じ作業ツリーを使う。コミットするときは `git -C <リポジトリ> status --short` を見て、自分が変えたファイルだけを名指しして `git add` する（`git add -A`・`git commit -a` は hook `command-guard.py` が止める。HAR-009）。push の前は `git -C <リポジトリ> log --oneline @{u}..HEAD` で出ていくコミットが自分のものだけかを見て、確かめた先頭のコミットを名指しした push だけのコマンド（`git -C <リポジトリ> push origin <コミット>:main`）で行う（ほかのコマンドとつなぐ・名指ししないと hook が止める。Cpp-HAR-032・HAR-013・Cpp-HAR-040・HAR-020）。

**共通コア・JS のエンジンのタグを上げる依頼**（2026-12-08、田中さんが決めた）：JSInterpreter の feature/js-lezer のセッション（jsinterpreter-lezer）から、共通コア（multilang-core-*）・JS のエンジン（multilang-lezer-*）のタグを上げる依頼が来たら、次までは田中さんに尋ねずに進めてよい：deploy.yml のタグ（INTERP_CORE_REF・INTERP_LEZER_REF）と CLAUDE.md のタグの一覧の書き換え、いつもの確認（重い確認は、ほかのセッションと重ならないよう 1 つずつ）、このリポジトリへのコミット、台帳 XR-037 への 1 行のコミット（台帳は push しない）。
共通コアが変わるときは、いつもの確認に加えて、古いタグの共通コアと新しいタグの共通コアで、このリポジトリの題材とテストのプログラムの止まり方（humanStep の停止点・ステップ数・出力・エラーの文面）を比べる（いつもの確認は、前も後も手元の今の共通コアで比べるので、共通コアの違いが見えない）。依頼に書かれていない違いがあれば、「想定していないこと」として田中さんに尋ねる。
済んだら依頼元に、コミットの番号と確かめたこと（test:dom の結果と、依頼に書かれた振る舞いの変化を確かめた結果）を返す。
**push・公開は、依頼元のセッションが田中さんの許可を取って、コミットを名指しした形で行う**（このセッションでは push しない）。push の後の CI の結果は、依頼元のセッションが見て、このリポジトリのセッションに一言返す（成功なら run の番号、落ちたらその知らせ。落ちたときに直すのはこのリポジトリのセッション）。
想定していないこと（ハーネスの新しい HAR でコミットが止まる、画面や止まり方が意図せず変わるなど）は、これまでどおり田中さんに尋ねる。

## 作業上の注意

### 授業で本番稼働中のリポジトリ

JSVisualizer と BhvVisualizer は「ソフトウェア基礎論」（2026-09-30〜2027 年 1 月）で本番稼働中。BhvVisualizer は JSVisualizer の公開版を `<iframe>` で埋め込んでいるため、JSVisualizer の main への push はその日のうちに学生の画面を変える。

- JSInterpreter・JSVisualizer・BhvVisualizer の **main には触らない**。マージは学期後（2027 年 2 月以降）で、その前に必ず確認を取る
- 画面（JSVisualizer）・共通コア（JSInterpreter）に Java のために足すものは、**作業ブランチ**（worktree の `../JSVisualizer-multilang`・`../JSInterpreter-core`）に足す。JS 版の画面が変わらないことを、PyVisualizer の `scripts/capture-js-dom.mjs`（変更前後のビルドの画面の HTML を比べる）で確かめる。Python 版が壊れないことも PyVisualizer のテストで確かめる
- 作業ブランチに push しても、JSVisualizer のデプロイは動かない（デプロイは main への push だけ）
- **土台の参照はタグで固定する**（[multilang-plan.md](../PyVisualizer/docs/multilang-plan.md) 3.1 節）。CI は兄弟リポジトリをタグ（いまの最新は JSInterpreter の `multilang-core-2026.12.15`・`multilang-master-2026.11.25.2`・`multilang-lezer-2026.12.29`（共通コアは 2026-12-15 に .12.08 から・エンジンは 2026-12-29 に .12.27 から上げた。台帳 XR-060・XR-073・XR-037：画面の `build:interp` が JS のエンジンを feature/js-lezer（`../JSInterpreter-lezer`）から作る。CI はそこを取って `npm ci` してから画面を作る。master は画面の package.json の `file:../JSInterpreter` のために残す。手元の作業ツリーの点検は `npm run doctor`）、JSVisualizer の `multilang-2026.12.12`（2026-12-12 に上げた。.12.07.3 から。言語プロファイルの `messages`（ADR-023 ★6）。Java の表示の違いは `node scripts/capture-dom.mjs --base-visualizer multilang-2026.12.11` で読んだ（`36_threads` の文言だけ）。画面にタグを付ける前は、CppVisualizer の `node scripts/check-siblings.mjs --all` の印が要る（hook）。共通コアの違いは `node scripts/capture-dom.mjs --base-core <古いタグ>` で比べる）。同じ日に 2 つ目を付けるときは `.2` を付ける）で取得する。作業ブランチに Java のための変更を足したら、新しいタグを付けて参照を上げる（PyVisualizer の参照は、PyVisualizer の都合で上げる）
- 手元の開発は、兄弟ディレクトリの worktree を `file:` で参照する（PyVisualizer の `package.json` と同じ）

### 確認を取ること

- push、GitHub のリポジトリの作成・公開設定の変更、タグの push、デプロイにつながる操作は、実行する前に確認を取る（**hook が強制する**：`.claude/settings.json` の `permissions.ask` と `.claude/hooks/command-guard.py`）
- **CI を無駄に走らせない**（Cpp-HAR-028 を写す。HAR-010）：文書だけ（`docs/`・直下の `*.md`）の push では CI は走らない（`deploy.yml` の `paths-ignore`。文書のテストはコミットの前に hook が流す）。公開の結果を引継ぎ・報告書に書くだけのコミットは、すぐには push せず、次の作業のコミットと一緒に出す。公開の手動の実行の最中に push しない（push と手動の実行は別のまとまりにしたが、同じ種類の新しい実行は、走っている実行を取り消す）
- 運用中の 3 つのリポジトリ（`../JSVisualizer`・`../JSInterpreter`・`../BhvVisualizer`）は書き換えない（**hook が強制する**：`.claude/hooks/protect-production.py`）
- 計画・方針を変えたら [docs/development-plan.md](docs/development-plan.md) の表を更新する（経緯の正はそちら。このファイルのステータスは表を指すだけ）
- **引継ぎは、頼まれなくても応答を終える前に今の状態にする**（利用者がいつセッションを終えても、次のセッションで続きができるように）。[docs/handoff.md](docs/handoff.md) の「0. 最新」に、済んだこと・コミットしていない変更・push や公開の有無・確認待ちのこと・次にやることを書く（**hook が強制する**：Stop の hook `.claude/hooks/handoff-gate.py`。セッションの始まりには、SessionStart の hook `.claude/hooks/handoff-show.py` が「0. 最新」を表示する。HAR-007）
- ADR を足したら、写しの文書（[docs/sources-of-truth.md](docs/sources-of-truth.md) の 2 節）を読んで追いつかせ、「反映済みの印」を上げる（`tests/docs.test.js` が失敗して知らせる）

### ドキュメント

- ドキュメントは日本語で書く（初学者にも分かる平易な日本語。英語のマニュアル・README は別に用意する）
- 設計上の決定は `docs/adr/ADR-NNN-*.md` に記録する（JSVisualizer・PyVisualizer と同じ流儀）
- Phase ごとに報告書（`docs/phaseN-report.md`）を書く（PyVisualizer の `docs/phase0-report.md`〜`phase5-report.md` と同じ形）

### テスト

- テストは Node 標準の `node:test` を使う（ES modules のまま追加の設定なしで動く。PyVisualizer と同じ）
- **Java の意味論の正しさは、本物の Java と比べるテストで確認する**：同じプログラムを `java Main.java`（JDK 11 以降の単一ファイルの実行。この環境の OpenJDK 21 で `javac` なしに動く）でも実行し、(1) 出力と例外の種類（とメッセージ）、(2) 変数の状態の変化の列を比べる。(2) は JDI（`jdk.jdi` モジュール。この環境にある）を使う小さな Java のプログラムで取り出す（Phase 0 で作る）
- **利用者に見える ADR には例とテストを付ける**：画面やステップ実行で何が表示される／されないかを決める・直す ADR には、利用者に見える例（入力のプログラムと「表示される／されない」）を実装用語なしで書き、同じ例をテストにする（テスト名に ADR 番号。`tests/adr-examples.test.js`）。テストは、直す前のコードで失敗することを確かめてから足す
- **エラーメッセージ**：日本語は初学者向けの説明、英語表示では本物の Java（`javac`・JVM）と同じ文面（PyVisualizer の ADR-010）。訳し漏れを、エンジンのソースからメッセージを集めて検出するテストを最初から作る（PyVisualizer の `tests/messages-en.test.js`）

## PyVisualizer の手本

同じ役割のものは、PyVisualizer の作りに合わせる。

| 役割 | PyVisualizer のファイル |
|---|---|
| ソース → AST（Lezer の木の変換・構文エラーの説明） | `src/engine/parse.js` |
| 評価器（トレースの記録・スコープ・演算） | `src/engine/interpreter.js` |
| 値の表現・表示（repr）・比較 | `src/engine/values.js` |
| クラス・インスタンス・例外 | `src/engine/objects.js` |
| 組み込み関数・メソッド | `src/engine/builtins.js` |
| デバッガー（共通コアの `TraceDebugger` の派生、ノードの分類 `NODE_CATEGORIES`） | `src/engine/py-debugger.js` |
| エラーメッセージの英語化 | `src/engine/messages-en.js` |
| 言語プロファイル（エンジン・エディタ・色分け・実行トレースの行・`valueModel`・`localizeError`） | `src/lang/python.js`、`src/register-python.js`、`src/app.js` |
| ビルド（JSVisualizer の画面＋言語プロファイル → `web/`） | `scripts/build.mjs` |
| 本物の処理系との比較テスト | `tests/oracle.test.js`、`tests/line-state.test.js`（`tests/tools/trace_states.py`） |
| ADR の例のテスト | `tests/adr-examples.test.js` |
| 画面の確認（全サンプル × 全タブ） | `scripts/capture-spike.mjs` |
| マニュアルのスクリーンショット | `scripts/capture-manual-screenshots.mjs` |
| デプロイ | `.github/workflows/deploy.yml`（ビルドとデプロイを別のジョブにする。1 つのジョブだと成果物が見えずに失敗することがあった） |
| 計画・報告書・ADR | `docs/development-plan.md`、`docs/phase0-report.md`〜、`docs/adr/` |

PyVisualizer で分かったこと（同じ失敗を避ける）：

- コード表示のオレンジ（評価中の式）は、トレースのイベントの `end` で決まる。**`end` は式にだけ付け、文には付けない**（付けると実行直後にソース全体がオレンジになる。PyVisualizer の ADR-008）
- 「人」のステップで止まってほしい所（ループ変数への代入・例外を捕まえた所など）は、専用のノード（`LoopBinding` など）として記録し、ノードの分類（`stopOnExit`）と言語プロファイルの `traceRowTypes` に入れる
- 書式（`printf`・`String.format`）や小数の表示は、本物の処理系と大量の組み合わせで比べるテストを作る（PyVisualizer の `tests/format.test.js`）
- 新しいノード型を足したら、変数の状態の比較のチェックポイント（文の一覧）にも入れる

## コマンド

```bash
npm install                     # 兄弟ディレクトリに ../JSInterpreter-core・../JSVisualizer-multilang が必要（file: 依存）
npm test                        # 全テスト（本物の Java との比較に java が必要。初回は約 2 分、本物の結果を tests/.cache/ に残すので 2 回目からは十数秒）
npm run coverage                # 同じテストを、src/ の行・分岐の網羅率の計測つきで（Node 組み込み。表はテストの出力の最後）
npm run coverage:check          # カバレッジの抜けの確認：テストが通っていない行のうち、理由（tests/coverage-allowlist.json）のないものを一覧にする
npm run test:alone              # 単独で流すテスト（深い再帰の画面）だけ。coverage:check・mutation:check を -- --defer-alone で流したあとに（HAR-023）
npm run test:dom                # 画面の回帰テスト：HEAD（--base で変更可）と作業中のソースで、全サンプル × 5 位置 × 全タブの表示を比べる（約 4 分）
node scripts/capture-dom.mjs --base-visualizer <画面のタグ>   # 比べる相手だけ古い画面でビルドする（画面のタグを上げるとき）
npm run mutation:check          # わざと壊す確認（mutation）：表の壊し方をテストが見つけるか（前に通ってから壊すファイル・テストのファイル・壊し方が変わった通りだけ。-- --all で全部）
npm run doctor                  # 開発環境の点検（java・JDI・兄弟の worktree のタグ・Chromium・hooks）
node scripts/build.mjs --serve  # ビルドして http://127.0.0.1:8124/ で確認（PyVisualizer は 8123）
node scripts/run.mjs Main.java  # エンジンだけで実行（インタープリター単体の CLI の元。既定は英語の文面、--lang ja で日本語。--trace out.json）
node scripts/build-lib.mjs      # インタープリター単体の配布物（java-interpreter.js・CLI）を dist/ に作る（ADR-017。使い方は docs/library.md。--release は Release 用）
java Main.java                  # 本物の Java で実行（比較の正解）
java tests/tools/TraceStates.java Main.java   # 本物の Java の変数の状態の変化（JDI）
node scripts/capture-spike.mjs <出力先>        # 全サンプル × 全タブのスクリーンショットとブラウザのエラー
node scripts/shot.mjs 14_binary_tree --human 6 --tab memory -o <出力.png>   # 1 つの場面の撮影
node scripts/harness-stamp.mjs check coverage｜test-dom            # 印が今のソースと合うか（わざと壊す確認は node scripts/mutation-check.mjs --status [ファイル…]）
```

## 構成（Phase 0 時点）

| 役割 | ファイル |
|---|---|
| ソース → AST・構文エラーの説明 | `src/engine/parse.js` |
| 静的な検査（コンパイルエラー。ADR-004） | `src/engine/check.js` |
| 評価器 | `src/engine/interpreter.js` |
| 値の表現・表示（ADR-002） | `src/engine/values.js` |
| クラス・インスタンス・例外 | `src/engine/objects.js` |
| 組み込みのクラス・メソッド・書式 | `src/engine/builtins.js` |
| デバッガー（ノードの分類。ADR-003） | `src/engine/java-debugger.js` |
| 言語プロファイル | `src/lang/java.js`、`src/register-java.js`、`src/app.js` |
| インタープリター単体（ライブラリの API・値の JSON の形。ADR-017） | `src/lib/java-interpreter.js`・`src/lib/to-json.js`（使い方と約束は `docs/library.md`。テストは `tests/library.test.js`） |
| 本物の Java との比較 | `tests/oracle.test.js`（出力・例外・コンパイルエラー）、`tests/line-state.test.js`（`tests/tools/TraceStates.java`、JDI）、`tests/format.test.js`（`tests/tools/FormatEcho.java`） |

Java で分かったこと（Phase 5 で足したもの）：

- JDK のクラス（`ArrayList`・`StringBuilder`・ラッパー型・`enum`）を変数の状態の比較で書くときは、`tests/tools/TraceStates.java`（JDI 側）と `tests/tools/state-changes.js`（こちら側）を同じ書き方にそろえる（`[1, 2]`・`StringBuilder("ab")`・`Color.GREEN`）。新しい組み込みのクラスを足したら、両方に足す
- `@lezer/java` は入れ子の型引数の `>>` をシフト演算子として読むので、`parse.js` の `splitGenericClosers` で直してから読む
- `HashMap`・`HashSet` の繰り返しの順序は、本物の表（容量・`hash ^ (hash >>> 16)`・同じ位置は入れた順・9 個で広げる）を `src/engine/maps.js` で再現している（ADR-009）。JDI 側は `HashMap` の `table`・`LinkedHashMap` の `head`/`after`・`TreeMap` の木を読む。`Map.of`・`Set.of` は本物の順序が実行ごとに変わるので、比較では文字列の順に並べる
- ラムダ式の本体は `lambda` という名前のフレームで実行し、とらえた外側の変数を作ったときに写す（本物と同じ）。`forEach` などがラムダ式を呼ぶ 1 回を `LambdaCall`、式だけの本体を `LambdaBody` のイベントにして、「人」のステップが各回に止まるようにした（共通コアの「呼び出しの直後のノードが本体の始まり」の判定のため。ADR-010）。変数の状態の比較では、ラムダ式のフレームは比べない
- ストリームは JS のジェネレーターをつないだ遅延評価（`src/engine/streams.js`）。要素ごとに filter → map と進む順序を本物と同じにしている。`map(x -> …)` の結果の型は、静的な検査がラムダ式の本体の型（`bodyType`）から決める。メソッドの呼び出しの検査は、受け手の型を引数より先に求める（`collect(Collectors.groupingBy(s -> …))` の `s` の型のため。ADR-011）
- 入れ子のクラス（`static class Point`）の値は、変数の状態の比較では JDI と同じく `Main$Point{…}` と書く。例外の文面・`toString()` の既定の名前も本物の `getClass().getName()` と同じ `Main$E`（`JClass.binaryName`。`qualifiedName` の `Main.E` は `enum` の `valueOf` の文面だけ。ADR-018）
- `@lezer/java` は `to`・`with`・`requires` などのモジュールの宣言の語をどこでも予約語として読むので、`parse.js` の `maskModuleWords` で読む前に置き換える（名前は元のソースから切り出す。ADR-018）
- `iterator()` の値は画面では `Iterator` の 1 語で、変数の状態の比較では両側とも `<Iterator>`（JDI 側は `java.util.Iterator` を実装したクラス。`Scanner` も実装しているので除く。ADR-018）
- キュー・スタック（`LinkedList`・`Stack`・`ArrayDeque`・`PriorityQueue`）は、リストと同じ印 `__jlist` に種類を入れる（`src/engine/queues.js`）。見せる配列はいつも本物の繰り返しの順。`ArrayDeque` は本物の環状の配列（`head`・`tail`）を、`PriorityQueue` は本物の `siftUp`・`siftDown` を再現し、繰り返しの途中の変更は種類ごとの本物のイテレーターに合わせる。`PriorityQueue` の並べ替えは写しの上で行い、終わってから書き戻す（比べ方のラムダ式を呼んでいる途中の中身を見せない。見せると変数の状態の比較が本物と合わない）。`ArrayDeque`・`PriorityQueue` は `List` ではないので、`instanceof List`・`equals` の扱いが違う（ADR-019）
- `switch` の型パターン（`case Integer i when …`）は `@lezer/java` が読めないので、`parse.js` の `maskSwitchPatterns` が読む前に同じ長さの名前（`$…$`）に置き換え、`when` の条件は条件のほかを空白にしたソースを別に読む。`record` はパーサーが `static final` の入れ子のクラスに変え、読み出しのメソッド（`p.x()`）は本物と同じくフレームのあるメソッド。try-with-resources の `close()` は `ResourceClose` のイベント。変数の状態の比較では、`record` のコンパイラが作った `equals`・`hashCode`・`toString` は比べず、フレームを出る時点の変数は最後に `return` を実行した所のもの（JDI の MethodExit と同じ。ADR-020）。自作の `Iterable` の拡張 `for` は、`iterator()`・`hasNext()`・`next()` を自作のメソッドとして呼ぶ（`IteratorCall` のイベント。JDI もこの 3 つに入る。ADR-021）
- `java.util.Random` は組み込みのオブジェクト（`builtins.js` の `createRandom`。`Scanner` と同じく画面・変数の状態の比較では `Random` の 1 語）で、本物の計算を写しているので種を決めれば同じ列。`Math.random()` は別の列（種 42）のまま。列は `tests/random.test.js`（`tests/tools/RandomEcho.java`）が多くの種と上限で本物と比べる（ADR-022）
- `Arrays.asList(配列)` のリストは、配列を指す JS の `Proxy`（`values.js` の `makeAsList`。`__jlist` は `'Arrays.asList'`、`__jbacking` が配列）で、読み書きを配列に通す。大きさを変えるメソッドは `collections.js` の `asListMethod`。画面では欄 `a` を 1 つ持つオブジェクト（ADR-024）
- スレッド（ADR-023 段階 1）は `src/engine/threads.js` のスケジューラーが、スレッドごとに駆動役（共通コアの `Trampoline`）を持ち、止まる所（`join`・`Thread.sleep`・取れない鍵・終わり）で合図 `BLOCK` を `yield` して切り替える。記録は `FlowRecorder`（`interpreter.js` の `JavaRecorder`。2 つ目のスレッドを `start()` するまで流れを足さないので、スレッドのないトレースは変わらない）。フィールドの読み書きは `rt.threads.access` に知らせる（競合の候補。`src/engine/race.js` は GoVisualizer の写し）。入れ子の `drive` の中（組み込みのメソッドが呼ぶラムダ式）では止まれないのでエラーにする。変数の状態の比較は、スレッドごとの列（main 以外は「スレッド名|」）で比べ、スレッドが書き換える物は static フィールドに置く。段階 2（プール・`Future`・`wait`／`notify`・`CountDownLatch`・`ReentrantLock`・`ConcurrentHashMap`）もスケジューラーのメソッド（`threads.js`）で、待ちの説明は画面の短い英語（`WAITING (Future of pool-1-thread-1)`）。`ConcurrentHashMap` の順は `maps.js` が本物の `transfer` を写す（`tests/chm.test.js`）。ラムダ式の本体の検査例外は、そのインターフェースのメソッドの `throws` で決まる（`submit` は本体が値を返せば `Callable`）。本物と比べるスレッドの題材は、仕事の受け取り・鍵の取り合いの順が実行の速さで変わらない形にし（眠る時間の差を大きく取る・1 つずつ待つ）、負荷をかけて本物を何回か流して確かめる（2026-12-13 に CI の遅い機械で 3 回落ちた）。テストが動かす本物の java には `JAVA_OPTS`（`-XX:-UsePerfData`。`tests/tools/real-cache.js`）を渡す
- 画面（言語プロファイル・評価器のトレースの形）を変えたら、コミットの前に `npm run test:dom` を流し、出た違いが意図どおりかを読む（**hook が強制する**：`.claude/hooks/commit-gate.py` が印 `.harness/test-dom.json` を照らし合わせ、表示が変わったときはコミットのメッセージに「test:dom」と意図を書かせる）。違いがなければ「表示は変わっていない」と言える。基準のファイルは置かない（全サンプルで 35 MB になるため。変更前は git worktree に HEAD をビルドして並べる）。矢印・図の座標と px の値は、フォントで変わるので取り除いて比べる（字間をわざと変える `--perturb` で、取り除けることを確かめた）
- **カバレッジの抜けの確認（ルーチン）**：`src/` を変えたら、コミットの前に `npm run coverage:check` を流す（**hook が強制する**：`commit-gate.py` が印 `.harness/coverage.json` を照らし合わせる。テスト・hook・壊すファイルを変えたら、関わるわざと壊す確認の通りの印も。`npm test` と同じテストを網羅率の計測つきで流す。2 回目からは十数秒）。テストが通っていない行のうち、`tests/coverage-allowlist.json` に理由のないものが出たら、次の順で片づける：
  1. 届く行なら、テストを足す。本物の Java と比べられるもの → `tests/cases/*.java`（出力・例外・変数の状態）か `tests/compile-errors/*.java`。比べられないもの（ハッシュ値の形・`Math.random()`・画面への見せ方）→ `tests/value-model.test.js` などに、決めた形をテストにする
  2. 届かない行（静的な検査が先に止める守りの行など）なら、`tests/coverage-allowlist.json` に理由（why）を書いて登録する。登録は行の中身で照らし合わせ（行番号は使わない）、通るようになった登録は「古い登録」と出るので外す。古い登録は失敗にはしない（Node のカバレッジは、テストのファイルごとの結果を合わせるとき、実際には通っていない守りの行を「通った」と数えることがある。2026-11-26 に、テストのファイルを足しただけで起きた）
  - テストを足すと、本物との食い違いが見つかることが多い（2026-11-26 には `StringBuilder.delete` のメッセージ、`printf` の途中までの出力、`Math.round(int)` の型など 9 件）。その場合は直して、報告する
  - 2026-11-26 時点：行 99.0%・分岐 89.8%、通っていない 57 行はすべて理由つきで登録済み
  - 3 つの確認（`coverage:check`・`test:dom`・`mutation:check`）は、1 つのコマンドで `&` と `wait` で同時に流し、`run_in_background` で終わりの知らせを待つ（順に 377 秒 → 同時に 247 秒。HAR-015、台帳 XR-022）。`coverage:check` と `mutation:check` には `-- --defer-alone` を付け、3 つとも終わってから `npm run test:alone` を流す（深い再帰の画面のテストは、同時に流すとメモリが足りずに時間切れになりうるので、単独で流す。流すまでコミットの印が付かない。HAR-023）。終わりを `while pgrep -f …` で待たない（hook が止める）。落ちたら、落ちたものだけを流し直す
  - わざと壊す確認（mutation）は、ふだん（コミットの前）は変わった通りだけを流す（`npm run mutation:check`。コミットするファイルに関わる通りの印を **hook が照らし合わせる**）。全部の通り（`-- --all`）は高々 1 日 1 回、人の手で流す。CI には載せない（Cpp-HAR-036・HAR-017、台帳 XR-034）
  - CI（push のたびのテスト）も `npm run coverage:check` で流すので、理由のない行が残っていると push の時点で失敗する
- テスト：`npm test` は初回が約 2 分、2 回目からは十数秒（510 件ほど。本物の Java の結果は `tests/.cache/` に、プログラム・入力・道具・JDK の版のハッシュで残す。`tests/tools/real-cache.js`。HAR-004）。`tests/cases/*.java`（同じ名前の `.stdin` は入力）・`tests/compile-errors/*.java` に足すと、本物の Java との比較に自動で入る

Java で分かったこと：

- 評価器の関数はジェネレーター関数で、子の評価は `yield` で駆動役（共通コアの `drive`。ADR-013・ADR-016）に渡す（Java の再帰が深くても JS のスタックは深くならない）。評価器に関数を足すときは、子を評価するならジェネレーター関数にして `yield` で呼ぶ。同期の関数（組み込みのメソッドの道具 `rt.bctx` など）から評価器を呼ぶときは `drive(…)` で包む。深さの上限は 2,000 段（画面の最大ステップ数 50,000 の中で、止まらない再帰が `StackOverflowError` で止まる深さ。ほかの言語の 3,000 段とはそろえない。ADR-016）
- 記録は書き込みを数え、書き込みのない外側のフレームは写さない（共通コアの `TrackingRecorder`・`TrackedMap`・`noteHeapWrite`。ADR-014・ADR-016）。評価器に、物の中身を書き換える所を足したら `noteHeapWrite()` を呼ぶ。組み込みのメソッドを足したら、読むだけかを考えて `READ_ONLY`・`PURE_CLASSES`（`interpreter.js`）を直す。知らせ忘れは `tests/write-tracking.test.js`（追跡あり・なしのトレースを全プログラムで比べる）が見つける。書き換える形は `tests/cases/write_tracking_outer.java` に足す
- 自作の総称クラス・総称メソッド（ADR-015）：実行は本物と同じく型消去で、型引数は見せ方にだけ使う。静的な検査が型パラメータの表（`check.js` の `tvars`）で `T` を型として扱い、呼び出しごとに型引数を決めて印（`typeArgMap`・`new` の `objType`）を付け、評価器がフレームの名前（`<Integer>max`・`Box<String>`）と変数の型（`Integer a`）に使う。型の置き換えは `src/engine/generics.js`。JDI のフレームの名前はメソッドの名前だけなので、`tests/tools/state-changes.js` は名前から型引数を外して比べる。総称のインターフェース・総称クラスの継承（ADR-025）は、`generics.js` の `superTypeArgs`・`superView`（`IntBox` を `Box<Integer>` として見る）で親のメソッドの型を置き換える。ラムダ式の値は自分のインターフェースを持たないので、`default` メソッドは静的な検査の印 `recvType` で探す。ワイルドカード（ADR-026）は、静的な検査の `expr` が式の型を求めるたびにキャプチャ（`CAP#n`。上限・下限を `captures` に持つ）にし、評価器への印（`markType`）ではキャプチャを戻す（評価器・画面は `CAP#n` を知らない）。誤りの文面の `CAP#n` は、`err` が文面ごとに 1 から振り直す
- エラーを作る場所で、日本語の説明と `javac` の英語の文面を対にする（`compileError(日本語, loc, javac)`）。対になっていることは `tests/messages-en.test.js` が調べる
- ラベル（`outer:`。ADR-027）は新しいノード型にせず、パーサーがラベルの付いた文に列挙されない `labels`（`[{ name, loc }]`）を持たせる。ループ・`switch` は `loopControl` で自分のラベルの合図だけを受け止め、ループでない文は `evaluate` の `exit` の後で受け止める。到達の解析（`hasBreak`）はラベルつきの `break` を入れ子の深さによらず数える
- 匿名クラス（ADR-028）は、パーサーが囲むクラスの入れ子の宣言（`anonymous` に作るもとの型・`scopeTypeParams` に使える型パラメータ）として置き、式は `NewExpression` の `anonymous`（`Main$1`）だけ。静的な検査は式のある場所で本体を検査する（外側の変数が見えるように）。評価器は、外側の物・とらえた変数を列挙されない `__inner` に持ち、とらえた変数はそれを使うメソッドのローカル変数として置く（`frame.captured`。変数の状態の比較では外す）。外側のクラスのフィールド・メソッドは `enclosing`・`fieldInScope` でたどる（check.js・interpreter.js に同じ名前の道具）
- `@Override`・二重の宣言の検査と `getClass()`（ADR-029）は `check.js` の `checkOverrideMark`・`checkDuplicates`。組み込みのクラス・インターフェースに、書き換えられるメソッドを足したら `OVERRIDABLE` に足す（足し忘れると、正しい `@Override` が誤りになる。題材は `tests/cases/override_marks.java`）。`getClass()` の値はクラスごとに 1 つの組み込みの物（`interpreter.js` の `classValue`）で、組み込みの値を足したら `classNames` に本物の名前を足す（決められないものは null にして「まだ対応していません」）
- クラスリテラル（ADR-030）は、`@lezer/java` が `Dog.class` を読めないので、`parse.js` の `maskClassLiterals` が読む前に `Dog$class` に置き換え、値が型の名前の `Literal`（`jtype: 'Class'`）にする。値は `getClass()` と同じ物。`synchronized (Main.class)` の鍵は `lockKey`（`static synchronized` のメソッドと同じ `JClass`）。`java.util.Objects` は `builtins.js`
- ラムダ式の値の型（ADR-031）は、`check.js` の `checkFn` が付ける印 `fnType`（入れた先のインターフェース）で、評価器の `lambdaIface` が見る（キャスト・`instanceof`）。`Iterable`・`AutoCloseable`・`Comparable` も `fiDescriptor` で関数型インターフェースとして扱う
- 総称メソッドの型引数を代入先の型から決める（ADR-032）：`check.js` の `inferDiamond` が、呼び出しの式に代入先の型の印 `inferTarget` を付け、`instMethod` が `fromTarget` で使う。引数の式は先に調べるので、入れる先が決まった後で `refine` で決め直す。`List.of(…)`・`asList` の要素の型を広げてよいかは `polyFits`
- 境界が組み込みの型の型パラメータ（`T extends List<Integer>`。ADR-033）の値は、`check.js` の `boundView` が境界の型として見る。組み込みのメソッドの検査を足したら、受け手・引数の型を `boundView` に通す
- 見つからない名前（ADR-034）は、`known-names.js`（本物の JDK 21 から作った名前の表。手で直さず `node scripts/gen-known-names.mjs` で作り直す）で「Java にはあるが未対応」と「書き間違い」を分ける。誤りを作るときは `noMethod`・`noField`・`missingClass` を使う。組み込みのクラスを足したら、スクリプトの一覧 `OWN` に足して作り直す。型パラメータの数の表 `ARITY`（`typeArity`。`Map<String>`・`String<Integer>` の検査）も同じスクリプトが作る
- 初期化ブロック・`import static`（ADR-035）：ブロックは `InitializerBlock`（クラスのメンバー。`static` のものだけ、フレームの外にイベントを 1 つ置く。ないと呼び出し木が `main` を見失う。「人」のステップは止まらない）で、`runFieldInits` がフィールドの初期化子と書いた順に実行する。`static` のブロックは `static { }` という名前のフレーム（JDI の `<clinit>` と同じく、変数の状態の比較では比べない）。コンストラクタのないクラスには、パーサーが引数なしのもの（`implicit`）を足す。初期化の間は、コンストラクタの引数を `hidden` で隠す。`import static` の名前と、`enum` の中の `values()`・`name()` は、静的な検査の `asStaticMember` が `Math.max`・`Level.values`・`this.name` の形に書き換える
- メソッドの中のクラス（ADR-036）は、パーサーが囲むクラスの入れ子の宣言（`local` に本物の名前 `Main$1Node`・`static` か・見える範囲）として置き、文は `LocalClassDeclaration`（名前だけ。記録しない）。とらえた変数・外側の物は `__inner`（クラス → 写しの `Map`。継いだクラスの分も）に持ち、宣言を通ったときに写して `ctx.closures` で渡す。`new ArrayList<>() {{ … }}` は、静的な検査の始めに匿名クラスの印を外して `initBlocks` を付け、ふつうの `new` で作った物を `this` にしてブロックを実行する（`runInitBlocks`。型は `thisType`）。JDI の側では、この匿名クラスの物はもとのコレクションとして読む（`jdkType`）
- `BigInteger`（ADR-037）の値は `JBigInteger`（`values.js`。中は JS の `BigInt`）で、メソッドの表（引数の形・戻り値の型・計算）は `src/engine/bigint.js` の `BIGINTEGER_METHODS`。静的な検査と評価器が同じ表を使う。本物に公開されていない多重定義があるメソッドには `overloaded` を付ける（`javac` の文面が変わる）。`==` の両側の型の組は `check.js` の `checkComparable`・`unrelated` が調べ、親子の関係が分からない組は通す。ほかのクラスと無関係な組み込みのクラスを足したら `SOLID` に足す（正しい組の題材は `tests/cases/compare_types.java`）
- 日付と時刻（ADR-038）の値は `JTime`（`values.js`。`kind` がクラスの名前、`text` が `toString()`）で、クラスごとの表 `TIME`（`src/engine/time.js`。定数・`static` のメソッド・メソッドの引数の形と戻り値の型と計算）を、静的な検査と評価器が一緒に使う。メソッドを足すときは `TIME` に足すだけでよい（`tests/time.test.js` が、表にあるものをすべて本物と比べる）。クラスを足したら `scripts/gen-known-names.mjs` の `OWN` と `TraceStates.java` にも足す。曜日・月・単位は組み込みの `enum`（`objects.js` の `timeEnum`）。`List.of(配列)` などの可変長引数は `values.js` の `varargs` に通す
- `AbstractMap.SimpleEntry`・`SimpleImmutableEntry`（ADR-039）は、`Map.Entry` の下の別々の型（`check.js` の `COLL_SUPER`・`ENTRY_TYPES`。パーサーの `parse.js` の `simpleEntryOf` が、`AbstractMap` の中のクラスとして書いてある名前を確かめて、印の import を足す）で、値は `Map.Entry` と同じ `JEntry` に列挙されない種類の印 `__jentryKind` を足す（`maps.js` の `simpleEntry`。記録の写しは `values.js` の `javaCloneHook` が印を保つ）。初期化子のない `final` の検査は `check.js` の `checkBlankFinals`（台帳 XR-082）
- 変数の状態の比較は、JDI の行単位のステップに合わせ、「同じフレームで行が変わった最初の enter のイベント」をチェックポイントにする（文の一覧を持たない）。新しいノード型を足しても、チェックポイントの一覧を直す必要はない
