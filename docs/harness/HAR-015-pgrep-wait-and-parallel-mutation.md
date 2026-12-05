# HAR-015: 確認の終わりを待つ見張りが自分に当たって抜けない・わざと壊す確認を並べて流す（Cpp-HAR-034 を写す。台帳 XR-022）

- 日付: 2026-12-05
- 状態: 済み

## きっかけ

GoVisualizer で、長い確認（わざと壊す確認）の終わりを `while pgrep -f mutation-check.mjs …; do sleep 5; done` で待ったところ、
`pgrep -f` が待っているシェル自身（文面に同じ文字列を含む）に当たり、確認が終わっても抜けなかった（ループの回が 9 分・6 分、人のセッションが 10 分むだに待った）。
`kill $(pgrep -f …)` も同じ理由で自分のシェルに当たる。わざと壊す確認は 1 通りずつ順に流していて、1 回分の作業でいちばん長い待ちだった（GoVisualizer の HAR-009・HAR-003）。
ハーネスの正の CppVisualizer が直し（Cpp-HAR-034）、台帳 XR-022 で JavaVisualizer に写すことになった。JavaVisualizer では起きていないが、同じ hook・スクリプトなので同じ穴があった。

## 変えた仕組み（Cpp-HAR-034 と同じ）

- `.claude/hooks/command-guard.py`：`pgrep_full_in_wait`（`while`・`until` の条件の `pgrep -f` を止める。`[ ]` を含むパターンと heredoc の中は通す）、
  `pgrep_full_into_kill`（`$(pgrep -f …)` と `kill`、`pgrep -f … | xargs kill` を止める）。Monitor の道具にも効かせる（`.claude/settings.json` の matcher を `Bash|Monitor`）
- `scripts/mutation-check.mjs`：作業ツリーを `JAVAV_MUTATION_JOBS`（既定は 4 と CPU の数の小さいほう）だけ作り、それぞれで 1 通りずつ並べて流す（壊す前の確認も並べる）。
  `SIGINT`・`SIGTERM`・`SIGHUP` で子のテストを止め、作業ツリーを消す。並べてもぶつからないことを先に確かめた：画面のテストは空いたポートを探す（`serve-free`。Cpp-HAR-023）、
  本物の Java の結果のキャッシュ（`tests/.cache/`）は作業ツリーごと、一時的なファイルは実行ごとの `mkdtemp`
- `tests/harness.test.js`：Cpp と同じ例（止める 4 例を Bash と Monitor の両方で・通す 5 例・matcher に Monitor、kill に渡す形の止める 5 例・通す 3 例）
- わざと壊す確認に 3 通り（待ちの判定を外す・`[ ]` も止める・kill に渡す形の判定を外す）
- 印を `Cpp-HAR-035` に上げた（HAR-016 と一緒に）

## 確かめ方

- わざと壊す確認（mutation）：56 通りすべてを見つけた（4 つ並べて 129 秒）。途中で、手元の画面では壊れた状態を作れなくなった 1 通りを外した（HAR-014 の追記）
- 3 つの確認を同時に流す（台帳 XR-022 の測り方。16 CPU・メモリ 7.6 GB の手元。3 回とも全部通った）：

| 流し方 | coverage:check | test:dom | mutation:check（4 つ並べる） | 合計 | 空きメモリの最小 |
|---|---|---|---|---|---|
| 順に | 23 秒 | 225 秒 | 129 秒 | 377 秒 | — |
| 同時に（1 回目） | 37 秒 | 249 秒 | 156 秒 | 248 秒 | 約 3.7 GB |
| 同時に（2 回目） | 37 秒 | 248 秒 | 157 秒 | 247 秒 | 約 3.8 GB |

  合計はいちばん長い `test:dom` で決まり、約 2 分（約 34%）縮む。空きメモリは CppVisualizer（1.4〜1.7 GB）より多い。CLAUDE.md の「ルーチン」に書いた
