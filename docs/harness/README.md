<!-- 反映済み: Cpp-HAR-044 -->
# ハーネス（エージェントが動く環境）の記録

JavaVisualizer のハーネス（テスト・オラクル・hooks・権限・CI・スクリプト）と、その変更の記録。計画は [harness-plan.md](../harness-plan.md)。

**ハーネスの正は CppVisualizer**（[sources-of-truth.md](../sources-of-truth.md) の 1 節）。ここにあるものの多くはその写しで（HAR-001）、写したファイルの中の `Cpp-HAR-NNN` は CppVisualizer の `docs/harness/` の記録を指す。先頭の `<!-- 反映済み: Cpp-HAR-NNN -->` は、CppVisualizer のどの HAR まで読んで、こちらに要るかを決めたか（`tests/docs.test.js` が、CppVisualizer が手元にあるときに向こうの最新と比べる）。

## ルールと、それを強制している仕組み

CLAUDE.md のルールのうち、仕組みで強制しているもの。仕組みを足したら、ここと CLAUDE.md の該当の行を直す（CLAUDE.md の行は、仕組みを指す 1 行にする）。

| ルール | 仕組み | 確かめているテスト |
|---|---|---|
| JSInterpreter・JSVisualizer・BhvVisualizer（運用中）の main を書き換えない | PreToolUse の hook [`.claude/hooks/protect-production.py`](../../.claude/hooks/protect-production.py)：そのファイルの Edit・Write と、書き換えるコマンドを止める（Cpp-HAR-007）。タグの一覧と heredoc の中身・引用符の中の `>`・`;`・`|` は止めない（Cpp-HAR-026・035。HAR-008・016） | `tests/harness.test.js` |
| push・タグの push・公開（ワークフローの手動の実行）につながる操作は、確認を取る | `.claude/settings.json` の `permissions.ask`（`git push`・`gh workflow run` など）と、hook [`.claude/hooks/command-guard.py`](../../.claude/hooks/command-guard.py)（`git -C x push` の形も拾う） | `tests/harness.test.js` |
| `pkill -f`・`killall` を使わない（自分のシェルに当たる） | hook `command-guard.py` が止める（Cpp-HAR-005） | `tests/harness.test.js` |
| 確認の終わりを `while pgrep -f …` で待たない・`pgrep -f` の結果をそのまま `kill` に渡さない（自分のシェルに当たる） | hook `command-guard.py` が Bash と Monitor で止める（Cpp-HAR-034。台帳 XR-022。HAR-015） | `tests/harness.test.js` |
| 共有のリポジトリ（agentic-coding-notes・作業ブランチの worktree）で、ファイルを名指ししないでコミットに入れない（`git add -A`・`git add .`・`git commit -a`） | hook `command-guard.py` が、このリポジトリの外（`cd` の先・`git -C` の先）での操作を止める（Cpp-HAR-029。台帳 XR-013。HAR-009） | `tests/harness.test.js` |
| リポジトリと一時ディレクトリの外を `rm -r` で消さない | hook `command-guard.py` が人に確かめる | `tests/harness.test.js` |
| リポジトリの直下に、決まったもの以外を置かない | テスト（Cpp-HAR-006） | `tests/harness.test.js` |
| テストが通り、通っていない行に理由がある状態で main に入れる。公開は手動の実行だけ | CI（[`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)。push・プルリクエストで `npm run coverage:check`、本物の Java との比較を含む） | `tests/harness.test.js`（CI の参照するタグと CLAUDE.md の一致、公開のジョブが手動の実行だけ） |
| 文書だけの push では CI を走らせない。push の CI が公開の手動の実行を取り消さない | [`deploy.yml`](../../.github/workflows/deploy.yml) の push の `paths-ignore`（`docs/**`・`*.md`）と、`concurrency` の `group` にイベントの種類（Cpp-HAR-028。HAR-010） | `tests/harness.test.js` |
| `src/`・`tests/`・`samples/` を変えたら、コミットの前に `npm run coverage:check` を通す | `coverage:check` が通ると印（`.harness/coverage.json`、確かめたファイルの中身のハッシュ）を書き、hook [`.claude/hooks/commit-gate.py`](../../.claude/hooks/commit-gate.py) が `git commit` の前に照らし合わせる。「理由のない行」が一度でも出たら、流し直して通っても測り方のぶれで済ませず、その行に届くテストがあるかを確かめる（文章だけのルール。Cpp-HAR-044。向こうの題材とエンジンの直しは C++ だけのことなので写さない） | `tests/harness.test.js` |
| 画面に出るもの（エンジン・言語プロファイル・画面の入口・サンプル）を変えたら、コミットの前に `npm run test:dom` を流し、違いを読む | `test:dom` が全サンプルを比べ終わると印（`.harness/test-dom.json`、表示が変わったサンプルの数も）を書き、`commit-gate.py` が照らし合わせる。表示が変わったときは、コミットのメッセージに「test:dom」と意図した違いを書かないと通さない | `tests/harness.test.js` |
| テスト・hook・ソースを変えたら、わざと壊したコードをテストが見つけることを確かめる（テストを弱めない） | [`scripts/mutation-check.mjs`](../../scripts/mutation-check.mjs)（`npm run mutation:check`）が、表の壊し方のうち、前に通ってから壊し方・壊すファイル・テストのファイルが変わった通りだけを流し、見つけた通りの鍵を印（`.harness/mutation.json`）に書く。`commit-gate.py` がコミットするファイルに関わる通りの印を照らし合わせる。全部の通り（`--all`）は高々 1 日 1 回、人の手で流し、1 日以上たったら SessionStart の hook（`handoff-show.py`）が知らせる（Cpp-HAR-036。台帳 XR-034。HAR-017）。テストはプロセスグループごと止め、前の回が残した一時的な作業ツリーを起動のときに片付ける（Cpp-HAR-037。台帳 XR-035。HAR-019） | `tests/harness.test.js` |
| 画面（JSVisualizer の作業ブランチ）にタグを付ける前に、JS・Python・Java・C の画面が変わらないことを確かめる | `commit-gate.py` が `../JSVisualizer-multilang` での `git tag` の前に、CppVisualizer の印（`../CppVisualizer/.harness/siblings.json`。CppVisualizer の `node scripts/check-siblings.mjs --all` が書く）を照らし合わせる | `tests/harness.test.js` |
| ほかのリポジトリのセッションと同時に道具を動かせる（ポートを決め打ちにしない） | 配信のサーバーは [`scripts/lib/serve-free.mjs`](../../scripts/lib/serve-free.mjs) で立て、ふさがっていたら次のポートを使う（Cpp-HAR-023。台帳 XR-010） | `tests/harness.test.js`（`scripts/` が esbuild の `serve` を直接呼ばないことも） |
| 確認の途中でソースが変わったら、確かめたことにしない | `coverage:check`・`test:dom` は、始まりと終わりのハッシュが違えば印を書かない。`mutation:check` は、途中で鍵が変わった通りを印に書かない（Cpp-HAR-004） | — |
| 利用者に見える例のある ADR には、例のテストを付ける。済みの Phase には報告書。文書が指すファイルは実在する | テスト | [`tests/docs.test.js`](../../tests/docs.test.js) |
| エラーの日本語と英語（`javac`・JVM の文面）を対にする | テスト | `tests/messages-en.test.js` |
| 文書（CLAUDE.md・`docs/`・README・`manual/`）を変えたら、コミットの前に文書のテストを通す | `commit-gate.py` が、その場で `tests/docs.test.js`・`tests/manual.test.js`（数秒）を流し、失敗したら止める（印は使わない。Cpp-HAR-022） | `tests/harness.test.js` |
| 他のリポジトリに回した課題を、報告書に書くだけで終わらせない | 台帳 `../agentic-coding-notes/cross-repo/`（1 件 1 ファイル）。SessionStart の hook [`.claude/hooks/cross-repo-ledger.py`](../../.claude/hooks/cross-repo-ledger.py) が、関係する「まだ」の項目を見せる。報告書・ADR の「残ったこと」「影響」で他のリポジトリに触れる行は台帳の番号を書く（Cpp-HAR-016） | `tests/docs.test.js`・`tests/harness.test.js` |
| 利用者が「次のセッションで続きができるようにして」と言わずにセッションを終えても、次のセッションで続きができる | Stop の hook [`.claude/hooks/handoff-gate.py`](../../.claude/hooks/handoff-gate.py)：応答を終える所で、引継ぎ（`docs/handoff.md`）が最後の変更より古ければ、終わらせずに引継ぎを書かせる（Cpp-HAR-020） | `tests/harness.test.js` |
| 次のセッションが、頼まなくても引継ぎを読んで始める | SessionStart の hook [`.claude/hooks/handoff-show.py`](../../.claude/hooks/handoff-show.py)：セッションの始まりに引継ぎの「0. 最新」の節を表示する（HAR-007。CppVisualizer にも写された。Cpp-HAR-027） | `tests/harness.test.js` |
| 同じことを書いた文書のうち、どれが正かを決め、写しを古くしない。引継ぎ・CLAUDE.md を、毎回読むべき今のことだけに保つ | [`docs/sources-of-truth.md`](../sources-of-truth.md)。ADR の写し（README・マニュアル・開発計画書・CLAUDE.md）に「反映済みの印」を書き、最新の ADR と違えば失敗する。引継ぎは「0.」の節 1 つ・80 行まで、CLAUDE.md のステータスは 600 字まで（Cpp-HAR-021） | `tests/docs.test.js` |
| マニュアルの画像・ページの中のリンクが切れていない。日本語版と英語版の節・画像・使える範囲の表のコードがそろっている。サンプルの数が合っている | テスト（Cpp-HAR-019。写した時点で英語版の抜けを見つけた。HAR-003） | [`tests/manual.test.js`](../../tests/manual.test.js) |
| 本物の Java と同じに動く | テスト（`java`・`javac`・JDI と比べる。本物の結果は `tests/.cache/` に残す。HAR-004） | `tests/oracle.test.js`・`tests/line-state.test.js` ほか |

**わざと壊す確認（mutation）について**：ミューテーションテスト（mutation testing）の考え方で、テストされる側のコードをわざと壊し、テストが失敗する（誤りを見つける）ことを確かめる。一般のミューテーションテストの道具（Stryker・PIT など）は、決まった規則でコード全体から壊し方を機械的に大量に作るが、このリポジトリのものは、過去の不具合・ADR の決定・写した hook と文書の約束から、見張り続けたい誤りを人が 1 つずつ選んで表（`scripts/mutation-check.mjs` の `MUTATIONS`）に書き、壊し方ごとに見つけるはずのテストを決めておき、1 つでも見逃したら失敗にする。網羅的なものではない（2026-12-11 時点で 82 通り。2026-12-01 の 47 通りの内訳は、エンジンの過去の失敗 20・hook と道具 19・文書 8。その後にインタープリター単体（ADR-017）の 12 通りなど。[harness-plan.md](../harness-plan.md) 5 節）。文書では「わざと壊す確認（mutation）」のように両方を書く。

**まだ文章だけのルール**：ドキュメントを日本語の平易な文で書く、ADR の例のテストは「直す前のコードで失敗することを確かめてから足す」、JDK のクラスを足したら `TraceStates.java` と `state-changes.js` の書き方をそろえる（機械で確かめにくいもの）。

**写していない CppVisualizer の HAR**（読んで、今は写さないと決めたもの）：

| Cpp の HAR | 内容 | 写さない理由 |
|---|---|---|
| Cpp-HAR-024 | `test:dom` の比べる相手の記録を、リポジトリの外（`~/.cache/`）にキャッシュする | 2026-12-01 に、コミットされたもの（向こうの `ed5f466`）を読んだ。Java の `test:dom` は約 4 分（Cpp は約 8 分）で、キャッシュの効き目（Cpp で約半分）が小さい。待ち時間が気になったら写す |
| Cpp-HAR-039 | 画面の作業ブランチにタグを付ける前に、6 つの言語の画面の違いが、認めた違いの一覧に載ったものだけかを確かめる（`check-siblings.mjs`・`siblings-accepted.json`） | 2026-12-08 に読んだ。JavaVisualizer には兄弟の画面を比べる道具がなく、画面のタグを付けるのは CppVisualizer・JSInterpreter の側。追記 2（git が無視する場所を文書のテストが「ない」とする）は、こちらの `tests/docs.test.js` がもともと git に入らないパスを数えない（HAR-006）ので要らない。4 つのタグだけの作業ツリーで `tests/.cache` を消して流し、落ちないことを確かめた |

## ハーネスの変更の記録（HAR）

失敗が起きたら、指示を足すだけで済ませず、ハーネス（テスト・スクリプト・hooks・CI）の側を直し、ここに記録する。形は ADR と同じ：起きた失敗、変えた仕組み、その仕組みが失敗を止めることの確かめ方。

| HAR | 失敗・きっかけ | 仕組み | 状態 |
|---|---|---|---|
| [001](HAR-001-copied-from-cppvisualizer.md) | 07 章の点検で、C3・C4 を満たさず、H3・H4 が部分的だった | CppVisualizer のハーネスを写し、Java の構成に合わせた | 済み |
| [002](HAR-002-capture-before-code-loaded.md) | 画面の回帰テストが、`?code=` のサンプルを読み終える前に実行し、変えていない表示を「変わった」と報告した | `scripts/lib/dom-capture.mjs`・`scripts/lib/java-page.mjs` が読み込みを待つ | 済み |
| [003](HAR-003-manual-en-drift.md) | 英語のマニュアルだけ、`switch` 式・`instanceof` のパターンが「使える範囲」から抜けていた | 写した `tests/manual.test.js` が見つけた。英語版を直した | 済み |
| [004](HAR-004-real-java-cache.md) | 本物の Java を毎回起動していて、比較テスト（2 分半）を何度も流すわざと壊す確認が遅かった | `tests/tools/real-cache.js`（本物の結果を `tests/.cache/` に残す） | 済み |
| [005](HAR-005-mutation-first-run.md) | わざと壊す確認を初めて流し、38 通りのうち 3 通りを見逃した（ADR の追記にテストがない 2 件・壊し方の誤り 1 件） | `tests/adr-examples.test.js` に 2 つのテスト、壊し方を直した | 済み |
| [006](HAR-006-ci-missing-local-things.md) | 手元にだけあるもの（Chromium・`tests/.cache/`）に頼るテストが、CI で失敗した | CI に Chromium を入れる手順、`tests/docs.test.js` が git に入らないパスを数えない | 済み |
| [007](HAR-007-handoff-show-at-start.md) | 引継ぎを書く側は hook が強制するが、読む側は CLAUDE.md の文章頼みだった（利用者の問い） | SessionStart の hook `handoff-show.py` | 済み |
| [008](HAR-008-copy-cpp-har-025-027.md) | 守る hook が、兄弟のタグの一覧と heredoc の中身を書き換えと読んで止めた（台帳 XR-012。Cpp-HAR-025〜027 を読んだ） | `protect-production.py` を CppVisualizer の直したものに、`scripts/lib/page-ready.mjs` を写した | 済み |
| [009](HAR-009-shared-repo-add-all.md) | 共有の agentic-coding-notes で、別のリポジトリのセッションが `git add -A` をして、ほかのセッションの未コミットの変更まで自分のコミットに入れた（台帳 XR-013。Cpp-HAR-029 を写す） | `command-guard.py` が、このリポジトリの外での `git add -A`・`git commit -a` を止める | 済み |
| [010](HAR-010-ci-runs-on-docs.md) | 文書だけの push でも CI が全部走り、公開の手動の実行の最中の push が、公開を取り消しうる（Cpp-HAR-028 を写す。利用者の依頼） | `deploy.yml` の `paths-ignore` と `concurrency` の `group`、CLAUDE.md の進め方 | 済み |
| [011](HAR-011-sibling-tests-skipped-in-mutation.md) | わざと壊す確認の一時的な作業ツリーから兄弟が見えず、台帳・CppVisualizer を使う文書のテストが飛ばされていた（台帳 XR-014。Cpp-HAR-030 を写す） | `tests/docs.test.js` が兄弟を git の本体の作業ツリーの隣で探す。わざと壊す確認に 2 通り | 済み |
| [012](HAR-012-stale-mutation-targets.md) | わざと壊す確認の壊す場所が古くなったのが、全体を流すまで分からない（Cpp-HAR-031 を写す） | `mutation-check.mjs` が表を export し、`tests/harness.test.js` が壊す場所の有無を調べる | 済み |
| [013](HAR-013-shared-repo-push.md) | 共有のリポジトリで、出ていくコミットを確かめずに push する（Cpp-HAR-032 を写す） | hook `command-guard.py` が、外のリポジトリの push をほかのコマンドとつなぐと止め、push だけなら出ていくコミットを見せて確かめる。わざと壊す確認に 1 通り | 済み |
| [014](HAR-014-ui-deep-recursion.md) | 上限の深さで画面を動かすテストがなかった（Cpp-HAR-033 を写す。台帳 XR-021） | `tests/ui-deep-recursion.test.js` が上限の深さの止まらない再帰をブラウザで最後まで進め、全タブを開く。わざと壊す確認に 1 通り | 済み |
| [015](HAR-015-pgrep-wait-and-parallel-mutation.md) | 確認の終わりを待つ見張り（`while pgrep -f …`）が自分に当たって抜けない。わざと壊す確認が順に流れて長い（Cpp-HAR-034 を写す。台帳 XR-022） | `command-guard.py` が待ちと kill に渡す形を Bash・Monitor で止める。`mutation-check.mjs` が作業ツリーを 4 つ作って並べ、止められたら片付ける。わざと壊す確認に 3 通り | 済み |
| [016](HAR-016-quoted-redirect-misread.md) | 守る hook が、引用符の中の `>`・`;`・`|` をリダイレクト・区切りと読む（Cpp-HAR-035 を写す。台帳 XR-023） | `protect-production.py` の `mask_quotes`・`split_segments`。わざと壊す確認に 2 通り | 済み |
| [017](HAR-017-mutation-changed-only.md) | わざと壊す確認（mutation）を、テスト・hook を変えるたびに全部の通り流していたが、テストの穴はほぼすべて壊し方を足したときに見つかっていた（Cpp-HAR-036 を写す。台帳 XR-034） | `mutation-check.mjs`（通りごとの印・変わった通りだけ・`--all`・`--status`）・`commit-gate.py`（関わる通りの印だけ）・`handoff-show.py`（全部を流してから 1 日たったら知らせる）・`tests/harness.test.js` に 4 つ・わざと壊す確認に 6 通り | 済み |
| [018](HAR-018-sibling-change-breaks-base-build.md) | 画面の作業ブランチ（JSVisualizer の `a88ca48`）で JS の言語プロファイルがエンジンから読む名前が増え、手元のビルドと `test:dom` の比べる相手のビルドが落ちた（Cpp-HAR-038 とその追記。台帳 XR-036） | `scripts/build.mjs` の `engineStub` が、画面が JS のエンジンから読み込む名前を集めて出す。`capture-dom.mjs` は、比べる相手をその `build.mjs` でビルドできないときだけ今の `build.mjs` でビルドする | 済み |
| [019](HAR-019-mutation-leftover-dirs.md) | わざと壊す確認を止めると `node --test` の親だけが止まり、子のテスト（と java・JDI）が動き続けて一時的な作業ツリーを作り直す。SIGKILL で止められると作業ツリーが残る（Cpp-HAR-037。台帳 XR-035） | `mutation-check.mjs` がテストをプロセスグループごと止め（`spawnGroup`・`killGroup`）、作業ツリーの名前に作ったプロセスの番号を入れて、起動のときに前の回の残りを片付ける（`staleMutationDirs`） | 済み |
| [020](HAR-020-pinned-push.md) | 共有の agentic-coding-notes で、出ていくコミットを見せて push の許可を取ったあと、push までの間に別のセッションが足したコミットも出ていった（CppVisualizer で。Cpp-HAR-040 を写す） | `command-guard.py`（共有のリポジトリのブランチの push は、確かめたコミットを名指しした形 `push origin <コミット>:main` だけを通す。タグは通す）・`tests/harness.test.js`・わざと壊す確認に 2 通り | 済み |
| [021](HAR-021-tag-listing-misread.md) | 画面の作業ブランチのタグの一覧を見るだけのコマンド（`tag --sort=…`・`--contains` など）を、タグを作る形として止めた（GoVisualizer で。Cpp-HAR-041 を写す。台帳 XR-042） | `commit-gate.py` の `tag_creates`（名前があり、一覧の形の選択肢がないときだけタグを作る形）・`tests/harness.test.js`・わざと壊す確認に 2 通り | 済み |
| [022](HAR-022-dom-leftover-worktree.md) | 画面の比べ（`capture-dom.mjs`）が SIGKILL で止められると、`/tmp` に一時的な作業ツリーが残る（Cpp-HAR-042 を読んで、HAR-019 の起動時の片付けを写した） | `scripts/lib/stale-dirs.mjs`：作業ツリーの名前に作ったプロセスの番号を入れ、起動のときに番号のプロセスがもういないものを片付ける。SIGINT・SIGTERM・SIGHUP でも片付ける。テストは `tests/harness.test.js`、わざと壊す確認に 2 通り | 済み |
| [023](HAR-023-deep-recursion-alone.md) | CppVisualizer で、3 つの確認を同時に流すと、深い再帰の画面のテストがメモリ不足で時間切れになった（Cpp-HAR-043 を写す。台帳 XR-066。こちらでは起きていない） | `scripts/lib/alone-tests.mjs`（単独で流すテストの一覧）・`scripts/test.mjs`・`--defer-alone`（後回し。`npm run test:alone` を流すまでコミットの印が付かない）・`tests/harness.test.js`・わざと壊す確認に 3 通り | 済み |

## エージェントが使う道具

| 道具 | 使い方 |
|---|---|
| 全テスト | `npm test`（本物の Java との比較を含む。本物の結果は `tests/.cache/`） |
| カバレッジの抜け | `npm run coverage:check`（通ると印を書く） |
| 単独で流すテスト（深い再帰の画面） | `npm run test:alone`（`coverage:check`・`mutation:check` を `-- --defer-alone` で流したあとに。HAR-023） |
| 画面の回帰 | `npm run test:dom`（HEAD と作業中のソース。全サンプルを比べると印を書く）、`--base-visualizer <画面のタグ>`（比べる相手だけ古い画面で。画面のタグを上げるとき） |
| わざと壊す確認（mutation） | `npm run mutation:check`（前に通ってから変わった通りだけ）・`-- --all`（全部。高々 1 日 1 回、人の手で）・`-- 名前の一部`（見つけた通りを印に足す） |
| 印の確認 | `node scripts/harness-stamp.mjs check coverage｜test-dom`・`node scripts/mutation-check.mjs --status [ファイル…]`（わざと壊す確認は通りごと） |
| 環境の点検 | `npm run doctor`（java・JDI・兄弟の worktree のタグ・CI と同じ作ったファイル・Chromium・hooks） |
| 全サンプル × 全タブの撮影 | `node scripts/capture-spike.mjs <出力先>` |
| 1 つの場面の撮影 | `node scripts/shot.mjs <サンプル｜ファイル.java> --human 6 --tab memory -o 出力.png`（同じ名前の `.stdin` を入力欄に入れる） |
| エンジンだけで実行 | `node scripts/run.mjs Main.java` |
