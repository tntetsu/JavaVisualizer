# HAR-016: 運用中のリポジトリを守る hook が、引用符の中の > ・ ; ・ | をリダイレクト・区切りと読む（Cpp-HAR-035 を写す。台帳 XR-023）

- 日付: 2026-12-05
- 状態: 済み

## きっかけ

GoVisualizer のループの回で、`node -e "…filter(c=>/^(maybe|run|runN):/.test(c))…"` を、`protect-production.py` が「このリポジトリの外への書き込み」と読んで止めた。
`bash_target` が、引用符の中でも `&&`・`||`・`;`・`|`・改行で区切り、引用符の中の `>`（アロー関数の `=>`）をリダイレクトと読んでいた（GoVisualizer の HAR-010）。
CppVisualizer が直し（Cpp-HAR-035）、台帳 XR-023 で JavaVisualizer に写すことになった。JavaVisualizer の hook も同じ書き方だった（起きてはいない）。

## 変えた仕組み（Cpp-HAR-035 と同じ）

- `.claude/hooks/protect-production.py`：`mask_quotes`（引用符の中の文字を `_` にした同じ長さの文字列）、`split_segments`（伏せた文字列で区切りの位置を探し、元の文字列を切る）。
  `bash_target` は、リダイレクトを伏せた文字列で探し、書き込み先は元の文字列から取って引用符を外す（`> "../x/a b.txt"` も止める）
- `tests/harness.test.js`：引用符の中の `>`・`;`・`|` を通す 5 例と、引用符で囲んだ書き込み先を止める 2 例
- わざと壊す確認（mutation）に 2 通り（引用符の中を伏せない・区切りを元の文字列で探す）。heredoc の壊し方の壊す場所を `split_segments(strip_heredocs(command))` に直した

ほかの hook（`command-guard.py`・`commit-gate.py`）の区切り方は変えていない（CppVisualizer・GoVisualizer と同じ）。

## 確かめ方

通す 5 例のうち 3 例（`grep -n 'a > ../JSVisualizer/x' …`・`echo "x; cd ../JSVisualizer && git commit -m x; y"`・`node -e "f(x=>../JSVisualizer/a)"`）は、
直す前の hook で止められ、直した後で通ることを確かめた（残る 2 例は、守るリポジトリへの書き込みに見えないので前から通る）。
