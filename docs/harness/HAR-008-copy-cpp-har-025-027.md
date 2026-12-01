# HAR-008: 守る hook がタグの一覧と heredoc の中身を止めていた（Cpp-HAR-025〜027 を写す）

- 日付: 2026-12-01
- 状態: 済み（台帳 XR-012）

## きっかけ

CppVisualizer に HAR-025〜027 が増えた（`tests/docs.test.js` の「反映済みの印」が知らせる）。読んで、こちらに要るものを写した。

- **Cpp-HAR-026**（台帳 XR-012）：運用中のリポジトリを守る hook `protect-production.py` が、書き換えでない操作を止めていた。PyVisualizer のセッションで見つかった（PyVisualizer の HAR-005）。この hook は CppVisualizer の写しなので、こちらにも同じ誤りがあった
  1. `git -C ../JSInterpreter tag -l "multilang-*"`（兄弟のタグを調べる）を、タグを作る操作と区別せずに止めた
  2. heredoc の中の文字列（`python3 - <<'EOF'` でファイルに書くデータ）を、コマンドと読んで止めた。改行で区切った 2 つ目のコマンドは、区切りとして扱っていなかった
- **Cpp-HAR-025**（台帳 XR-011）：こちらの HAR-002 の直しを、向こうが元の側に入れたもの。向こうは、読み込みに失敗したら 15 秒で区切り、画面のエラー表示を添えて止めるようにした。こちらは待ち続けていた
- **Cpp-HAR-027**：こちらの HAR-007（引継ぎをセッションの始まりに見せる）を、向こうが写したもの。こちらで変えるものはない

## 変えた仕組み

- `.claude/hooks/protect-production.py`：CppVisualizer の直したものを写した（`strip_heredocs` で heredoc の中身を除いてから調べる・改行でも区切る・`git tag` の一覧（引数なし・`-l`・`--list`・`-n`・`--contains`・`--points-at`）と `-v` は通す）。heredoc で書く先（`cat > ../JSVisualizer/x <<EOF`）とタグを作る・消す操作は、これまでどおり止める
- `scripts/lib/page-ready.mjs`（CppVisualizer の写し）の `waitForCode` を、`dom-capture.mjs`・`java-page.mjs` で使う
- `tests/harness.test.js`：向こうの例（hook の止める 5 つ・通す 5 つ、`waitForCode` が待ち続けないこと・`?code=` のない URL では待たないこと）を写した
- わざと壊す確認（mutation）に 2 通り：heredoc の中身をコマンドと読む、兄弟のタグの一覧を止める（42 通りになった）

## 確かめ方

- 直す前の hook では、足した hook のテストが 2 件とも失敗する（確かめた）
- わざと壊す確認（mutation）が、足した 2 通りを含めてすべて見つける

## 写していないもの

Cpp-HAR-024（`test:dom` の比べる相手のキャッシュ）は、読んだうえで今は写さない（[README.md](README.md) の「写していない」の表）。

## 教訓

写した hook の誤りは、写した先のすべてにある。元（CppVisualizer）で直したら、写した先にも同じテストごと写す（台帳で回す）。
