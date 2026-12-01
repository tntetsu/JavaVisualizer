# 引継ぎの履歴

[handoff.md](handoff.md) の古い「0. 最新」を、新しいものを上にして移しておく所。毎回は読まない（今の状態は handoff.md だけ）。

## 2026-12-01。台帳 XR-016 の JavaVisualizer の側：共通コアの参照を上げ、公開した）

#### 今の状態

- 台帳 XR-016（共通コアの `Recorder` が変わっていない変数の写しを前のイベントと共有する。JSInterpreter の ADR-018、タグ `multilang-core-2026.12.01`。タグは push 済み）の Java の側を済ませ、コミット `4fd6e48` を利用者の依頼で push した。push の CI は通った（run 46633884823。deploy は手動の実行でないので飛ばした）
- `deploy.yml` の `INTERP_CORE_REF` を `multilang-core-2026.12.01` に上げ、CLAUDE.md の「いまの最新は」も合わせた。手元の `../JSInterpreter-core` はすでにそのコミット（`b39951c`）
- `scripts/capture-dom.mjs` に `--base-core <タグ>`（比べる相手だけ共通コアの古いタグでビルド）と `--dump <dir>`（違いのあった場面の HTML 全体を書き出す）を足した
- 古いコア `multilang-core-2026.11.25.2` との画面の比較：30 本のうち 8 本・58 場面で違い。HTML 全体で比べ、すべて「変わった」の強調の印が消えたもの（消えた 3,979・増えた 0・ほかの違い 0）。`long` が BigInt で、`long[]` や循環を含むオブジェクトは `JSON.stringify` が失敗し、毎回「変わった」になっていた。記録は [ADR-012](adr/ADR-012-shared-snapshots.md)（例のテストは `tests/adr-examples.test.js`。共有なしで失敗することを確かめた）。写し 6 つの印を ADR-012 に上げ、開発計画に 1 行
- ゲート：`npm test` 516 件、`coverage:check`、わざと壊す確認（mutation、47 通り）を通した。`test:dom` の印は対象（src・samples・build）を変えていないので要らない。`npm test` の 1 回目に 1 件だけ失敗したが内容が取れず、その後 3 回は通った（ほかのセッションが台帳・CppVisualizer を書き換えている最中に、それを読む文書のテストが当たった可能性）
- 利用者の依頼で公開した（ワークフローの手動の実行、run 46634645499。`4fd6e48`。build・deploy とも成功）。公開版の `app.bundle.js` が写しの共有（`shareSnapshots`）を含むことを確かめた。Java 版の誤った「変わった」の強調は公開版でも消えた

#### 次にやること

1. 台帳 XR-016 に Java の側が済みと書き、Python・C/C++・Go も済んでいたので `done` にして一覧を作り直した（agentic-coding-notes のコミット `2d34d6c`）。利用者の依頼で push した。**台帳 XR-016 は `done`**
2. 利用者の依頼で、引継ぎをコミットして push した（`4cdd0ee`。文書だけなので CI は走らなかった）。**push していないコミットはない**。この行の書き換えだけ作業ツリーに置いている（文書だけ。次の作業と一緒にコミットする）
3. 公開は済み（上）。次に公開するときも、その回ごとに利用者の確認を取る
4. 台帳：JavaVisualizer に関係する「まだ」は XR-001・XR-009（どちらも学期後）だけ

## 2026-12-01。台帳 XR-013・XR-014 の JavaVisualizer の側を直し、Cpp-HAR-028〜030 を写した）

#### 今の状態

- 台帳 XR-013（共有の agentic-coding-notes・作業ブランチの worktree で `git add -A`・`git commit -a` をすると、ほかのセッションの未コミットの変更まで入れる）の JavaVisualizer の側を直した：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo`（Cpp-HAR-029）を写し、テストの例（止める 10・通す 7）も写した。直す前の hook でテストが失敗することを確かめた。記録は [harness/HAR-009](harness/HAR-009-shared-repo-add-all.md)。CLAUDE.md「他のリポジトリの参照と更新」に 1 行
- 利用者の依頼で Cpp-HAR-028 を写した（HAR-010）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`。文書だけの push では CI が走らない）、`concurrency` の `group` に `github.event_name`（push の CI が公開の手動の実行を取り消さない）。CLAUDE.md「確認を取ること」に進め方。テスト 2 つ（直す前の `deploy.yml` で失敗を確かめた）。`deploy.yml` を変えた push の CI は通った。文書だけの push（`28a8b45`）で CI が走らないことも確かめた
- ゲート：`coverage:check`・わざと壊す確認（mutation、47 通り）を通した。`test:dom` は対象のファイルを変えていないので流していない
- 利用者の依頼で push した：JavaVisualizer の `7642e9b`（XR-013）・`9917374`（HAR-010）。push の CI は通った（run 46573510802。deploy は手動の実行でないので飛ばした）。agentic-coding-notes も push した。こちらの台帳のコミット `021d64e` は、ほかのセッションが先に push していた。今回の push で出たのは、ほかのセッションのコミット 2 つ（`fda9056` GoVisualizer の地図、`8c041e5` XR-013 を済みに）。PyVisualizer の側も済み、**台帳 XR-013 は `done`**
- 利用者の依頼で台帳 XR-014（Cpp-HAR-030）の JavaVisualizer の側を直した（HAR-011）：`tests/docs.test.js` が台帳と CppVisualizer を `git rev-parse --git-common-dir` の隣で探す（わざと壊す確認の一時的な作業ツリーから見えず、3 つのテストが飛ばされていた）。わざと壊す確認（mutation）に 2 通り。直す前は 2 通りとも見逃し、直した後は見つけた（47 通り）。印は `Cpp-HAR-030`。写したときは CppVisualizer の HAR-030 は作業中だったが、その後コミットされた（`854349e`）
- 利用者の依頼で push した：JavaVisualizer の `82fbd36`（XR-014。CI は通った、run 46575021765）、agentic-coding-notes の `bc6a3af`（Py）・`5619281`（Java）・`4ca455d`（CppVisualizer のセッションのコミット。Cpp・Go の側を済みと書いたもの）。CppVisualizer も HAR-030 をコミットした（`854349e`）。**台帳 XR-014 は `done`**（CppVisualizer のセッションが閉じて push した。`220d362`）
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる（この引継ぎの書き換えは、HAR-010 の進め方どおり、文書だけなのですぐには push しない）。push・公開は利用者に確認を取ってから
2. 利用者の依頼で、引継ぎだけのコミット（`7108b85`・`28a8b45`）を push した。CI は始まらなかった（HAR-010 のとおり）。そのあとの HAR-010 の記録も push した（`0dcb008`）。**push していないコミットはない**。この行の書き換えだけ、コミットせずに作業ツリーに置いている（文書だけ。次の作業と一緒にコミットする）
3. 台帳：JavaVisualizer が直す先の「まだ」はない（XR-013・XR-014 は済み。XR-001・XR-009 は学期後）
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる。ADR を足したら [sources-of-truth.md](sources-of-truth.md) の 2 節の写しの印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

## 2026-12-01。台帳 XR-012 を直し、Cpp-HAR-025〜027 を読んで写した。setup-java を v5 に）

#### 今の状態

- 台帳 XR-012（守る hook が、兄弟のタグの一覧と heredoc の中身を書き換えと読んで止める）を直した：`protect-production.py` を CppVisualizer の直したもの（Cpp-HAR-026）に写し、テストの例も写した。直す前の hook でテストが 2 件失敗することを確かめた。記録は [harness/HAR-008](harness/HAR-008-copy-cpp-har-025-027.md)
- Cpp-HAR-025（読み込み待ち。元はこちらの HAR-002）：待ち続けずに 15 秒で止める `scripts/lib/page-ready.mjs` を写し、`dom-capture.mjs`・`java-page.mjs` で使う。Cpp-HAR-027 はこちらの HAR-007 の写しで、変えるものはない
- Cpp-HAR-024（`test:dom` のキャッシュ）は、コミットされたものを読み、今は写さないことにした（Java の `test:dom` は約 4 分で効き目が小さい。[harness/README.md](harness/README.md) の「写していない」の表）。印は `Cpp-HAR-027`
- わざと壊す確認（mutation）に 2 通り足して 42 通り。ゲート：`coverage:check`・わざと壊す確認（mutation）を通した。`test:dom` は対象のファイルを変えていないので流していない
- JavaVisualizer は利用者の依頼でコミットし（`9d2553c`）、push した。**push していないものはない**。台帳 XR-012 を `status: done` にして、agentic-coding-notes でコミットした（`6d3b658`。その後 push 済み）。利用者の依頼で、agentic-coding-notes の 07 章に残っていた「Java は XR-012 と Cpp-HAR-025〜027 が残っている」と「3つの今の姿」の表を今に合わせてコミットした（`128f455`。利用者の依頼で push した）。JavaVisualizer では、この引継ぎの書き換えをコミットして push した
- 公開（ワークフローの手動の実行）はしていない。2026-11-30 の公開（run 46414998967）のまま
- CI に「setup-java v4 は古い（Node.js 20）」の注意が出たので、利用者の依頼で `.github/workflows/deploy.yml` を `actions/setup-java@v5` に上げた（`821ee06`。v6 も出ている）。push の CI は通り（run 46548783227）、注意は消えた

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから。agentic-coding-notes の 07 章のコミット（`128f455`）は push 済み。この引継ぎを直した push の CI も `gh run list` で確かめる
2. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：JavaVisualizer が直す先の「まだ」はない（XR-001・XR-009 は学期後）
3. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）
4. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる
5. 前のセッションの状態は [handoff-history.md](handoff-history.md)

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

## 2026-11-30（ハーネス・コンテキストの層を CppVisualizer から写した）

#### 今の状態

- [harness-plan.md](harness-plan.md) の段階 A〜D と 3.5 節を行い、利用者の確認を取って push した（すべて push 済み。CI は通った）。利用者の依頼でワークフローを手動で実行して公開した（run 46414998967。公開したサイトで 01・31・33 のサンプルを最後まで実行し、ブラウザのエラー 0 件）。結果は計画書の 6 節、記録は [harness/README.md](harness/README.md)（HAR-001〜007）
- ゲート：全テスト 510 件・`coverage:check`・`test:dom`（30 本・2130 件が同じ）・わざと壊す確認（mutation、40 通り）を通し、印がそろっている
- 画面のタグを `multilang-2026.11.30.2` に上げた（CI と CLAUDE.md）。`capture-dom.mjs --base-visualizer multilang-2026.11.26.2` で Java の表示が変わらないことを確かめた
- `4ac7a91` の push で CI が失敗した（Chromium がない・ubuntu-26.04・`tests/.cache/` を探した。HAR-006）。3 回直して、`12af2b5` で CI が通った
- 本物の Java の結果を `tests/.cache/` に残すようにした（HAR-004）。全テストは 2 回目から十数秒
- 利用者の依頼で、セッションの始まりに引継ぎの「0. 最新」を表示する SessionStart の hook `handoff-show.py` を足した（HAR-007）。書く側（Stop の hook）と合わせて、頼まなくても続きができる
- agentic-coding-notes：07 章に 2.2 節（JavaVisualizer の再点検）、台帳に XR-011。XR-010 の直す先から JavaVisualizer を外した。どれも push 済み

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる。push・公開は利用者に確認を取ってから（2026-11-30 の次のセッションで確認：push していないものはない）
2. 済み（2026-11-30）：SessionStart の hook `handoff-show.py`（HAR-007）が、本物のセッションの始まりで「0. 最新」と台帳を表示した
2a. **次の作業の候補（1 番目）**：CppVisualizer が Cpp-HAR-024（`test:dom` の比べる相手のキャッシュ）を `ed5f466` でコミットした。読んで写すかを決める
3. 台帳（セッションの始まりに `cross-repo-ledger.py` が見せる）：XR-010（ポートの衝突）の Java の側は済み（直す先は PyVisualizer だけにした）。XR-011（取り込みの読み込み待ち）は CppVisualizer で直す
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）。CppVisualizer に HAR-007（引継ぎを始まりに表示する）を入れるかは、向こうのセッションで決める。Cpp-HAR-024（`test:dom` のキャッシュ）は読んだが、向こうがコミット前だったので写していない（[harness/README.md](harness/README.md) の「写していない」の表）
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

