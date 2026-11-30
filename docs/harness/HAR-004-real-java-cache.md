# HAR-004: 本物の Java を毎回起動していて、わざと壊す確認が遅かった

- 日付: 2026-11-30
- 状態: 済み

## きっかけ

わざと壊す確認（mutation。`scripts/mutation-check.mjs`）は、壊し方ごとにテストのファイルを流す。Java の比較テストは本物の Java を毎回起動していて、`tests/oracle.test.js` が約 50 秒、`tests/line-state.test.js` が約 95 秒、`tests/npe.test.js` が約 13 秒かかった。本物と比べる壊し方が十数通りあるので、確認だけで 20 分を超える。テストの側（本物の結果）は、プログラムと入力が同じなら変わらない。CppVisualizer は本物の gcc・gdb の結果を `tests/.cache/` に残していた。

## 変えた仕組み

- `tests/tools/real-cache.js`：本物の結果を、種類・道具のファイル（`TraceStates.java` など）の中身・プログラムの中身・入力・`java -version` のハッシュで `tests/.cache/` に残す（`.gitignore` に入れた）。エンジンの側は毎回実行する
- `tests/tools/java-oracle.js`（`runReal`）・`tests/line-state.test.js`・`tests/npe.test.js` が使う。タイムアウトなど一時的な失敗は残さない
- `scripts/mutation-check.mjs` は、`tests/.cache/` を一時的な作業ツリーにも写す

## 確かめ方

- 2 回目の実行：`oracle` 53 秒 → 1 秒、`line-state` 98 秒 → 1 秒、`npe` 13 秒 → 1 秒未満。結果は同じ（162・57・29 件が通る）
- わざと壊す確認で、本物と比べるテストが壊したエンジンを見つけること（キャッシュがエンジンの側を隠さないこと）

## 限界

CI は毎回まっさらな所で流すので、キャッシュは効かない（CI の時間は変わらない）。JDK を入れ替えると、`java -version` が変わるので自然に作り直す。
