# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-07。台帳 XR-035・XR-036 の写し。前は XR-034）

### 今の状態

- **XR-035・XR-036 の写し（利用者の依頼、2026-12-07。正は Cpp-HAR-037・038 とその追記、コミット 8bf254a・aae21af）＝ 済み・コミット済み（`148a58d`、利用者の確認を取った）・push はまだ**
  - [HAR-018](harness/HAR-018-sibling-change-breaks-base-build.md)（XR-036）：`scripts/build.mjs` の `engineStub`（画面が JS のエンジンから読み込む名前を集める。手で足す形にはしない、利用者の指示）、`scripts/capture-dom.mjs`（比べる相手を古い `build.mjs` でビルドできないときだけ今の `build.mjs` で）。手元のビルドは画面の作業ブランチ `5536974` で通るようになった（前は落ちていた）
  - [HAR-019](harness/HAR-019-mutation-leftover-dirs.md)（XR-035）：`scripts/mutation-check.mjs` の `spawnGroup`・`killGroup`・`staleMutationDirs`（接頭辞 `javav-mutation-<pid>-`）。グループごと止まるテストは node → java（JDI）→ 対象の JVM の形で確かめる（親だけ止める形で失敗するのを手で確かめた）
  - `tests/harness.test.js` に 3 つ（36 件通る）、わざと壊す確認に 4 通り。`docs/harness/README.md` の表と印（Cpp-HAR-038）。文書のテスト通る
  - 作業の前の /tmp：`/tmp/javav-mutation-*`・余分な git の作業ツリーはなかった。親のいない java（2026-11-30 に起動した `TraceStates.java … scanner_lines.java` と対象の JVM、2 組）が残っていたので、利用者の確認を取って止めた
- 重い確認（利用者の合図の後、同時に）：`coverage:check` 通過（行 99.1%）、`test:dom`「比べる相手の scripts/build.mjs ではビルドできないので…」が出て 31 本・2,201 件が同じ、`mutation:check`（引数なし）変わった 35 通り（66 通りのうち）すべて検出。流した後の /tmp・git の作業ツリーに残りなし
- **確認待ち**：push（文書だけでないので CI が走る）
- 台帳 XR-035・XR-036 には書かない（すべての写しの後に CppVisualizer のセッションでまとめる）。報告に「HAR の番号・コミット・流した通りの数・test:dom の結果・/tmp の残り」を書く
- 前の作業（XR-034、`ed939b3`）は push 済み・CI 成功。公開は 2026-12-05 のものが最新

### 次にやること

1. push の確認を取る（push だけのコマンドで。前に `git log --oneline @{u}..HEAD` を見る）。push したら CI の結果を引継ぎに書く（そのコミットはすぐには push しない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
