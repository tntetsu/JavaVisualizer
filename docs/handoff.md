# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-016 の JavaVisualizer の側：共通コアの参照を上げ、公開した）

### 今の状態

- 台帳 XR-016（共通コアの `Recorder` が変わっていない変数の写しを前のイベントと共有する。JSInterpreter の ADR-018、タグ `multilang-core-2026.12.01`。タグは push 済み）の Java の側を済ませ、コミット `4fd6e48` を利用者の依頼で push した。push の CI は通った（run 46633884823。deploy は手動の実行でないので飛ばした）
- `deploy.yml` の `INTERP_CORE_REF` を `multilang-core-2026.12.01` に上げ、CLAUDE.md の「いまの最新は」も合わせた。手元の `../JSInterpreter-core` はすでにそのコミット（`b39951c`）
- `scripts/capture-dom.mjs` に `--base-core <タグ>`（比べる相手だけ共通コアの古いタグでビルド）と `--dump <dir>`（違いのあった場面の HTML 全体を書き出す）を足した
- 古いコア `multilang-core-2026.11.25.2` との画面の比較：30 本のうち 8 本・58 場面で違い。HTML 全体で比べ、すべて「変わった」の強調の印が消えたもの（消えた 3,979・増えた 0・ほかの違い 0）。`long` が BigInt で、`long[]` や循環を含むオブジェクトは `JSON.stringify` が失敗し、毎回「変わった」になっていた。記録は [ADR-012](adr/ADR-012-shared-snapshots.md)（例のテストは `tests/adr-examples.test.js`。共有なしで失敗することを確かめた）。写し 6 つの印を ADR-012 に上げ、開発計画に 1 行
- ゲート：`npm test` 516 件、`coverage:check`、わざと壊す確認（mutation、47 通り）を通した。`test:dom` の印は対象（src・samples・build）を変えていないので要らない。`npm test` の 1 回目に 1 件だけ失敗したが内容が取れず、その後 3 回は通った（ほかのセッションが台帳・CppVisualizer を書き換えている最中に、それを読む文書のテストが当たった可能性）
- 利用者の依頼で公開した（ワークフローの手動の実行、run 46634645499。`4fd6e48`。build・deploy とも成功）。公開版の `app.bundle.js` が写しの共有（`shareSnapshots`）を含むことを確かめた。Java 版の誤った「変わった」の強調は公開版でも消えた

### 次にやること

1. 台帳 XR-016 に Java の側が済みと書き、Python・C/C++・Go も済んでいたので `done` にして一覧を作り直した（agentic-coding-notes のコミット `2d34d6c`）。利用者の依頼で push した。**台帳 XR-016 は `done`**
2. この引継ぎの書き換えはコミットしていない（文書だけ。HAR-010 の進め方どおり、次の作業と一緒にコミットする）
3. 公開は済み（上）。次に公開するときも、その回ごとに利用者の確認を取る
4. 台帳：JavaVisualizer に関係する「まだ」は XR-001・XR-009（どちらも学期後）だけ

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
