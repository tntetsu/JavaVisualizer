# HAR-023：深い再帰の画面のテストを、単独で流す（Cpp-HAR-043 を写す）

- 日付：2026-12-28
- 状態：済み
- 元：台帳 XR-066、CppVisualizer の `docs/harness/HAR-043-deep-recursion-alone.md`（コミット 8f1d78e。ハーネスの正）

## 起きた失敗

CppVisualizer で、3 つの確認（`coverage:check`・`test:dom`・`mutation:check`）を同時に流すと、深い再帰の画面のテスト（`tests/ui-deep-recursion.test.js`）が、空きメモリの少ないときに 3 回のうち 2 回時間切れになった。単独では通る。

こちらでは時間切れは起きていない。同じテストがあり、3 つの確認を同時に流す決まりも同じ（HAR-015）なので、起きる前に写した。同じ日に一度「起きたら写す」と決めたが、台帳 XR-066 に載ったのを受けて、写すことにした（田中さん「XRを読んで進めてください」）。

## 変えた仕組み（CppVisualizer の版と同じ形）

- [`scripts/lib/alone-tests.mjs`](../../scripts/lib/alone-tests.mjs)：単独で流すテストの一覧（今は 1 つ）。足すときはここだけを変える
- ふだん（`npm test`・`coverage:check`・`mutation:check`。CI も）：ほかのテストが終わってから、このテストを 1 つだけ流す。使い方は前と同じ
- 3 つの確認を同時に流すとき：`coverage:check` と `mutation:check` に `-- --defer-alone` を付けて後回しにし、3 つとも終わってから `npm run test:alone`（[`scripts/test.mjs`](../../scripts/test.mjs)）を流す
- 流し忘れを止める：後回しにした `coverage:check` は、途中の印（`coverage-part`）だけを書く。`test:alone` が通り、ソースが変わっていなければ、コミットに要る印（`coverage`）になる。それまで `commit-gate.py` がコミットを止める
- 後回しにした通りがあれば、`mutation:check -- --all` でも「全部を流した日時」は書かない

CppVisualizer との違い：こちらには今、深い再帰のテストを使うわざと壊す確認（mutation）の通りがない（HAR-014 の追記で外した）。後回しにする仕組みは、足したときのために同じ形で入れた。

## 確かめ方

- `tests/harness.test.js`：並べて流すテストと単独で流すテストを合わせると `tests/` のテスト全部になる。後回しにしただけではコミットが止まり、`test:alone` の後は通り、ソースが変わっていたら印を仕上げない
- わざと壊す確認に 3 通り（ほかと並べて流す・後回しでも全部の印を書く・ソースが変わっても印を仕上げる）
- 3 つの確認を新しい形で同時に流し、続けて `npm run test:alone` を流す（下の「結果」）

## 結果

2026-12-28 に、`--defer-alone` で 3 つを同時に流し、続けて `npm run test:alone` を流して、すべて通った（1 回）：

| 確認 | 終わるまで | 結果 |
|---|---|---|
| `coverage:check` | 84 秒 | 理由のない行 0（途中の印だけを書いた） |
| `mutation:check` | 292 秒 | 変わった 44 通りをすべて見つけた |
| `test:dom` | 327 秒 | 35 本・2485 件同じ |
| `test:alone`（3 つの後） | 8 秒 | 通った。`coverage` の印になった |

使える空きメモリの最小は約 3.3 GB。
