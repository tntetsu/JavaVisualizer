# ハーネス・コンテキストの計画（2026-11-30 初版。同じ日に段階 A〜D と 3.5 節を行った。結果は 6 節）

[agentic-coding-notes の 07 章](../../agentic-coding-notes/docs/agentic-coding/07-engineering-layers.md) の要件のうち、プロンプト（P1〜P3）・コンテキスト（C1〜C4）・ハーネス（H1〜H4）を、JavaVisualizer で満たすための計画。手本は **CppVisualizer**（2026-11-27 にハーネスを作り、2026-11-30 にコンテキストの層を仕組みにした。07 章 2.1 節・4.2 節）。この計画は、CppVisualizer のセッションから書いた（2026-11-30。利用者の依頼）。

| 要件 | 内容 |
|---|---|
| **C2** | 渡す情報を選ぶ（全部を貼らず、置き場所を指して読ませる） |
| **C3** | セッションの区切りを越えて状態を引き継ぐ |
| **C4** | 文書のどれを正とするかを決め、古くならないように保つ |
| **H1** | エージェントが道具で行動し、結果を見て次の手を決められる |
| **H2** | 正しさを機械で判定する仕組み（テスト・オラクル）を、エージェント自身が回せる |
| **H3** | 守らせたいルールを、文章ではなく仕組み（権限・hooks・CI）で強制する |
| **H4** | 失敗が起きたら、指示ではなくハーネスの側を直す |

範囲は JavaVisualizer。授業で運用中のリポジトリ（JSInterpreter・JSVisualizer の main、BhvVisualizer）は、触らせない仕組みを置くだけで、変更しない。

## 1. いまの状態（2026-11-30 の点検。CppVisualizer との差）

| 要件 | 判定 | 根拠 |
|---|---|---|
| P1〜P3・C1 | 満たす | 自然言語の指示、CLAUDE.md |
| C2 | 部分的 | CLAUDE.md は 143 行。「現在のステータス」が経緯を書き足す形 |
| C3 | **満たさない** | 引継ぎの文書（`docs/handoff.md`）がない。続きは報告書と CLAUDE.md から読み取るしかない |
| C4 | **満たさない** | 同じことを ADR・開発計画書・README（日英）・マニュアル（日英）・CLAUDE.md に書くが、正と写しの表も、写しがどこまで追いついたかの記録もない |
| H1 | 部分的 | `scripts/run.mjs`・`capture-spike.mjs` はある。環境の点検（`doctor`）・1 つの場面の撮影（`shot`）がない |
| H2 | 満たす（穴あり） | `java`・JDI との比較、演算子の優先順位の乱数比較、`coverage:check`、`test:dom`、ADR の例のテスト。**穴**：わざと壊す確認（mutation）がない（テストが誤りを見つけられるかを確かめていない）。文書の約束（ADR の例・リンク・報告書・マニュアルの日英）のテストがない |
| H3 | 部分的 | CI（push・PR で `coverage:check`、公開は手動の実行だけ）はある。**hooks・権限がない**。次はすべて CLAUDE.md の文章だけ：コミットの前に `coverage:check`・`test:dom`、push・タグの push・公開は確認を取る、運用中の main に触らない。CI の兄弟リポジトリのタグ（`multilang-2026.11.26.2`）と CLAUDE.md の一致も調べていない |
| H4 | 部分的 | 失敗からテストを直した例（カバレッジの「古い登録」の扱い `a5aab2b` など）はあるが、記録がない |

## 2. 方針

- **CppVisualizer から写して、Java 用に直す**。CppVisualizer で 21 件の失敗（HAR-001〜021）を経て直したものなので、作り直さない
- **写したものは「写し」として扱う**（C4）。ハーネスの正は CppVisualizer。`docs/harness/README.md` の先頭に `<!-- 反映済み: HAR-021 -->` の印を書き、CppVisualizer に HAR が増えたら、こちらに要るかを読んで印を上げる。CppVisualizer の `docs/sources-of-truth.md` に、この写しを書き足す
- 仕組みはリポジトリに置き、git で共有する（ユーザー全体の設定には置かない）
- 作業は **JavaVisualizer で起動したセッション**で行う（hooks と CLAUDE.md は、起動したリポジトリのものしか効かない）

## 3. 作業項目

### 3.1 段階 A：hooks・権限・記録（H3・H4）

| 項目 | 写す元（CppVisualizer） | Java 用に直すこと |
|---|---|---|
| 権限 | `.claude/settings.json` の `permissions.ask`（`git push`・`gh workflow run` など）・`additionalDirectories`（台帳） | そのまま |
| 運用中の main を守る | `.claude/hooks/protect-production.py`（HAR-007） | そのまま（守る先は同じ 3 つ） |
| 危ないコマンド | `.claude/hooks/command-guard.py`（`pkill -f`・外の `rm -r`・push につながる `gh`。HAR-005） | そのまま |
| 台帳 | `.claude/hooks/cross-repo-ledger.py`（HAR-016） | `REPO = "JavaVisualizer"` |
| 引継ぎ | `.claude/hooks/handoff-gate.py`（Stop。HAR-020） | そのまま |
| hook のテスト | `tests/harness.test.js` | CI のタグと CLAUDE.md の一致、リポジトリの直下に置くもの（HAR-006）を Java の構成に |
| 記録 | `docs/harness/README.md`（ルール → 仕組み → テストの表、HAR の索引） | HAR-001 は「CppVisualizer から写した」こと。表は Java の仕組みで書き直す |

### 3.2 段階 B：重い確認の印（H3）

- `scripts/harness-stamp.mjs` と `.claude/hooks/commit-gate.py`：`coverage:check`・`test:dom` が通ったら、確かめたファイルのハッシュを `.harness/` に書き、`git commit` の前に照らし合わせる。確認の途中でソースが変わったら印を書かない（HAR-004）。同じコマンドの中の書き換えも見る（HAR-010）
- `scripts/coverage-check.mjs`・`capture-dom.mjs` の終わりに印を書く処理を足す。`test:dom` は、表示が変わったらコミットのメッセージに「test:dom」と意図を書かせる
- `.gitignore` に `.harness/`

### 3.3 段階 C：機械で判定する範囲を広げる（H1・H2）

- `scripts/mutation-check.mjs`（わざと壊す確認（mutation））：壊し方の表は、**Java の過去の失敗**（Phase 0〜5 の報告書・コミットから洗い出す）と、写した hook の壊し方から作る。テスト・hook を変えたコミットの前に印を照らし合わせる
- `tests/docs.test.js`：ADR の例のテスト、済みの Phase の報告書、文書が指すファイルの実在、HAR の索引、台帳の番号（HAR-016）
- `tests/manual.test.js`：マニュアルの画像・リンク切れ、日英の節・画像の並び、使える範囲の表のコードの並び（HAR-019）
- `scripts/doctor.mjs`（`java`・JDK・兄弟の worktree・Chromium）と `scripts/shot.mjs`（1 つの場面の撮影）

### 3.4 段階 D：コンテキストの層（C2〜C4）

- `docs/handoff.md`：今の状態だけ（「0. 最新」の節 1 つ・80 行まで）。Stop の hook が書かせる
- `docs/sources-of-truth.md`：事柄ごとの正・写し・仕組み。ADR の写し（開発計画書・README の日英・マニュアルの日英・CLAUDE.md）に `<!-- 反映済み: ADR-011 -->` の印（最新の ADR は ADR-011。各写しが追いついていることを読んで確かめてから入れる）
- CLAUDE.md の「現在のステータス」を、開発計画書の表を指すだけにする（600 字まで）
- 上限と印は `tests/docs.test.js`（CppVisualizer の HAR-021 と同じ）

### 3.5 兄弟リポジトリのタグを上げる

CI の `VISUALIZER_REF` を `multilang-2026.11.26.2` から最新（2026-11-30 時点で `multilang-2026.11.30.2`）へ。Java の画面が変わらないことは CppVisualizer の `check-siblings --all` で確かめ済みだが、こちらでも `npm run test:dom` を流して確かめる。

## 4. 進め方

1. 段階 A → B → C → D の順に、1 セッションで行う（CppVisualizer の段階 A〜C は約 1 時間だった）
2. 段階ごとに CI が通ることを確かめる。CI の失敗も HAR に記録する
3. 最後に、07 章の要件で点検し直し、結果をこの計画書の「6. 結果」と、agentic-coding-notes の 07 章 2 節の表に書く
4. 写したことによる失敗（hook が Java の構成で誤って止めるなど）は、hook を直し、`tests/harness.test.js` に例を足す

## 5. 決めたこと（2026-11-30、田中さん）

| # | 事柄 | 決定 |
|---|---|---|
| 1 | ハーネスのファイルを、写しにするか、共有の置き場を作るか | **学期中は写し**（2 節の印で追いつかせる）。共有の置き場は学期後に **agentic-coding-notes** に作る（台帳 `cross-repo/` と同じ所。台帳 XR-009。非公開のリポジトリなので、公開リポジトリの CI から読む方法はそのときに決める） |
| 2 | わざと壊す確認（mutation）の壊し方の数 | 案のとおり：過去の失敗と hook から 20〜30 通り。網羅を目指さない |

## 6. 結果（2026-11-30）

段階 A〜D と 3.5 節を 1 セッションで行った。記録は [harness/README.md](harness/README.md)（HAR-001〜007）。

### 6.1 やったこと

| 段階 | 結果 |
|---|---|
| A：hooks・権限・記録 | `.claude/settings.json`（`permissions.ask`・台帳・hooks の登録）、hooks 5 つ（運用中の main を守る・危ないコマンド・台帳・引継ぎ・コミットの前の確認）、`tests/harness.test.js`（21 件）、`docs/harness/` |
| B：重い確認の印 | `scripts/harness-stamp.mjs`、`coverage:check`・`test:dom`・`mutation:check` が通ると印を書き、`commit-gate.py` が照らし合わせる。CppVisualizer にあとから増えた Cpp-HAR-022（文書だけのコミットでも文書のテストを流す）・Cpp-HAR-023（ポートがふさがっていたら次を使う。台帳 XR-010 の Java の側）も写した。画面のタグの前は CppVisualizer の印 `siblings` を照らし合わせる |
| C：機械で判定する範囲 | わざと壊す確認（mutation）39 通り（エンジンの過去の失敗 20・hook と道具 13・文書 6）、`tests/docs.test.js`・`tests/manual.test.js`、`npm run doctor`、`scripts/shot.mjs` |
| D：コンテキストの層 | `docs/handoff.md`（今の状態だけ）・`docs/sources-of-truth.md`・写し 6 つに「反映済み: ADR-011」の印・CLAUDE.md のステータスを表を指すだけに（600 字まで） |
| 3.5 節：画面のタグ | CI と CLAUDE.md を `multilang-2026.11.30.2` に上げた。比べる相手だけ古い画面でビルドする `capture-dom.mjs --base-visualizer` を足し、`multilang-2026.11.26.2` と比べて 30 本・2130 件がすべて同じ |

### 6.2 写したことで見つかったこと・直したこと

- **画面の回帰テストの取り込みの競合**（HAR-002）：サンプルを読み終える前に実行することがあり、変えていない表示を「変わった」と報告した。CppVisualizer の元の部品にも同じ穴がある（向こうで直す）
- **英語のマニュアルの直し漏れ**（HAR-003）：写したテストが、Phase 5 から抜けていた `switch` 式・`instanceof` のパターンを見つけた
- **本物の Java の結果のキャッシュ**（HAR-004）：全テストが約 2 分 → 2 回目から十数秒。わざと壊す確認 38 通りが約 2 分半
- **CI の失敗**（HAR-006）：写したテストが使う Chromium を CI に入れていなかった・文書のテストが git に入らない `tests/.cache/` を探した。直して CI が通った
- **わざと壊す確認の初回の見逃し 3 通り**（HAR-005）：ADR の追記 2 件にテストがなかった（足した）、壊し方の誤り 1 件
- 文書のテストを写すと、ADR・報告書の「影響」「残ったこと」の 6 行が台帳の番号なしと出た。どれも済んだこと・影響のないことの記述だったので、「済み」と書き添え、テストは「済み」「影響しない」を認めるようにした

### 6.3 07 章の要件での点検し直し

| 要件 | 前（1 節） | 後 | 根拠 |
|---|---|---|---|
| C2 | 部分的 | 満たす | CLAUDE.md のステータスは表を指すだけ（600 字まで）、引継ぎは今の状態だけ（80 行まで）。どちらもテストが強制する |
| C3 | 満たさない | 満たす | `docs/handoff.md` と Stop の hook（応答を終える前に、最後の変更より古ければ書かせる） |
| C4 | 満たさない | 満たす | `docs/sources-of-truth.md`、写しの「反映済みの印」、ハーネスの写しの印（`Cpp-HAR-NNN`） |
| H1 | 部分的 | 満たす | `npm run doctor`・`scripts/shot.mjs`、失敗したテストを CI のログに出す `coverage:check` |
| H2 | 満たす（穴あり） | 満たす | わざと壊す確認（38 通り）・文書のテスト・マニュアルのテスト。初回で見逃し 3 通りを見つけて直した |
| H3 | 部分的 | 満たす | hooks・権限・印。CI のタグと CLAUDE.md の一致のテスト |
| H4 | 部分的 | 満たす | `docs/harness/` の HAR-001〜007（このセッションの失敗も、ハーネスの側を直して記録した） |

### 6.4 残ったこと

- agentic-coding-notes の 07 章：利用者の依頼で、2 節の表に書き添え、2.2 節を足した（向こうの `4562299`。数字はあとで HAR-007・40 通りに合わせた）
- CppVisualizer の `scripts/lib/dom-capture.mjs` の読み込み待ち（HAR-002。向こうで直す。台帳 XR-011）→ 済み（向こうの Cpp-HAR-025。こちらは HAR-008 で、待ち続けない形を写し戻した）
- CI：最初の push で失敗し（HAR-006）、直して通った（`12af2b5`）。公開（手動の実行）も済み
- CppVisualizer に、引継ぎをセッションの始まりに表示する hook（HAR-007）を入れるか（向こうのセッションで決める）→ 入った（Cpp-HAR-027）
