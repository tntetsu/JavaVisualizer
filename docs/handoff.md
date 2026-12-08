# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-08。台帳 XR-037：JS のエンジンのタグを multilang-lezer-2026.12.08.2 に上げる。HAR-020（Cpp-HAR-040 の写し）。前は XR-037 の最初の上げ）

### 今の状態

- **JS のエンジンのタグを上げた（JSInterpreter feature/js-lezer のセッション jsinterpreter-lezer-fe の依頼）＝ 済み・コミット `aaa52df`・push 済み（利用者の指示「終わったらコミットして、push して」）**
  - `.github/workflows/deploy.yml` の `INTERP_LEZER_REF` と CLAUDE.md の「いまの最新は」を `multilang-lezer-2026.12.07.2` → `multilang-lezer-2026.12.08.2`（838922b）
  - Java の画面のビルドは JS のエンジンを差し替える（HAR-018）ので、Java の表示は変わらない（`test:dom` 31 本・2201 件すべて同じ）
  - 4 つのタグだけのきれいな作業ツリー（scratchpad）で CI と同じ手順が通った。冷えたキャッシュで流すと、本物の Java の比較が一時的に数件落ちることがあり、流し直すと通った
- **HAR-020（Cpp-HAR-040 の写し）＝ 済み・コミット `6781383`・push 済み**：`command-guard.py` は、外のリポジトリのブランチの push を `git -C <リポジトリ> push origin <コミット>:main`（確かめたコミットの名指し）だけ通す。タグは通す。Cpp-HAR-039 は写さない（README の表に理由）。印は Cpp-HAR-040
  - 重い確認：`coverage:check` 通過（行 99.1%）、`test:dom` 31 本同じ、わざと壊す確認（mutation）`mutation:check` 37 通りすべて検出
- 台帳 XR-037 の JavaVisualizer の欄に 1 行足した（agentic-coding-notes の `e6a46f5`。別のセッションの `88c29e3` の上に載せ直して、名指しの形で push）
- この引継ぎも、上の 2 つのコミットと一緒に push した。公開（ワークフローの手動の実行）はしていない（Java の表示は変わらないので、要るかは田中さんに聞く）

### 次にやること

1. push の CI の結果を見る。依頼元のセッション（jsinterpreter-lezer-fe）に返事を送る
2. 公開するかは田中さんに聞く（表示は変わらない）

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する

