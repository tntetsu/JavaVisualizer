# ADR-016: 駆動役・書き込みの追跡を共通コアのものに置き換え、呼び出しの深さの上限を 2,000 段にする

- ステータス: 採用（2026-12-05、田中さん「XR030 を進めてください」。上限は田中さんが 2,000 段を選んだ）
- 日付: 2026-12-05
- 台帳: XR-030（再帰の深さ・記録の時間・メモリの方式を共通コアと画面にまとめ、各言語の写しをなくす）
- 関連: ADR-013（駆動役）、ADR-014（書き込みの追跡）、JSInterpreter の ADR-019、GoVisualizer の docs/write-tracking-core-plan.md の 7 節

## 背景

駆動役（トランポリン。ADR-013）と書き込みの追跡（ADR-014）は、GoVisualizer で作ったものを、このリポジトリに写して持っていた。
Go・Python・C/C++・Java の 4 つに同じ写しがあったので、共通コア（JSInterpreter の `feature/interp-core`、タグ `multilang-core-2026.12.04`。ADR-019）にまとめた。
GoVisualizer・CppVisualizer は移し終えている。

田中さんの判断（2026-12-04、台帳 XR-030）は、移したあとで深さの上限を各言語 3,000 段にそろえること。ただし「Java は画面の最大ステップ数 50,000 に先に当たるかを確かめる」とされていた。
ADR-014 の決定 4 では、同じ理由で 1,200 段のままにしていた。

測ったこと（Node、最大ステップ数 50,000。止まらない再帰で 1 段あたりに記録するステップ数）：

| 止まらない再帰の形 | 1 段のステップ数 | 3,000 段のとき | 2,000 段のとき |
|---|---|---|---|
| `void f() { f(); }` | 5 | StackOverflowError | StackOverflowError |
| `return f(n + 1);` | 11 | StackOverflowError | StackOverflowError |
| 基底のない `n * fact(n - 1)` | 14 | StackOverflowError | StackOverflowError |
| `println` してから再帰 | 19 | 最大ステップ数を超えた | StackOverflowError |
| `fib` の基底の誤り（`n == 1` だけ） | 20 | 最大ステップ数を超えた | StackOverflowError |
| 奇数で基底を飛び越す（`f(n - 2)`） | 22 | 最大ステップ数を超えた | StackOverflowError |
| ローカル変数が 2 つ | 23 | 最大ステップ数を超えた | StackOverflowError |

止まる再帰（`sum(n)`）は行きと帰りで 1 段 26 ステップなので、上限をいくつにしても `sum(1920)` あたりで最大ステップ数に当たる。

## 決定

1. **駆動役・書き込みの追跡は、共通コアのものを使う**。このリポジトリの `trampoline.js`・`write-tracking.js` を消し、
   `drive`・`TrackingRecorder`・`TrackedMap`・`noteHeapWrite` を `js-interpreter/core` から取る。Java の足し分だった `invalidate()`（try の中の例外でトレースの末尾を切り詰めたとき）は、コアにある。
   評価器の約束（中身を書き換えたら `noteHeapWrite()`、切り詰めたら `invalidate()`）は変わらない
2. **呼び出しの深さの上限を 1,200 段から 2,000 段にする**（`main` を含むフレームの数。`MAX_CALL_DEPTH`）。ほかの言語の 3,000 段とはそろえない。
   2,000 段なら、測った止まらない再帰の 7 つの形がすべて `StackOverflowError` で止まる（1 段 23 ステップで 46,000）。止まる再帰は、最大ステップ数が許す所まで（`sum(1920)`）動く。
   3,000 段にすると、止まらない再帰の約半分が「最大ステップ数を超えた」で止まり、初学者に `StackOverflowError` を見せられない
3. 超えたときの説明は ADR-013 の決定 5 のまま（数だけ 2,000 段にする）
4. CI が参照するタグを、共通コア `multilang-core-2026.12.04`・画面 `multilang-2026.12.05`（深い呼び出しツリーを再帰せずにたどる。台帳 XR-021）に上げる

## 利用者に見える例（tests/adr-examples.test.js の ADR-016 例 1・2）

```java
static int sum(int n) { if (n == 0) return 0; return n + sum(n - 1); }
System.out.println(sum(1900));       // 例 1：前は「このツールで扱える深さは 1,200 段までです」で止まった。今は 1805950 と表示される

static void count(int n) { System.out.println(n); count(n - 1); }
count(3);                            // 例 2：「メソッドの呼び出しが深くなりすぎました（このツールで扱える深さは 2,000 段までです）。… java.lang.StackOverflowError」
                                     //       （3,000 段なら「最大ステップ数 50,000 を超えた」になる形。fib の基底の誤りなど 4 つの形で確かめる）
```

## 確かめたこと

- 置き換えの前と後で、全サンプル・全テストケース 74 本のトレースが、イベントごとに同一性の形まで同じ（`scripts/compare-traces.mjs`。CppVisualizer の写し）
- 追跡あり・なしのトレースが全プログラムで同じ（`tests/write-tracking.test.js`。共通コアのクラスで）
- 速さ：`sum(1900)` の記録が Node で 0.8 秒、止まらない再帰が 2,000 段で止まるまで 0.5 秒以下
- 画面：止まらない再帰が 2,000 段で止まったあとも、画面が最後まで進み、全タブでエラーが出ない（`tests/ui-deep-recursion.test.js`。HAR-014）
- 画面と共通コアのタグを上げても、全サンプルの表示が変わらない（`node scripts/capture-dom.mjs --base-visualizer multilang-2026.11.30.2 --base-core multilang-core-2026.12.01`）

## 影響

- わざと壊す確認（mutation）から、駆動役と `TrackedMap` そのものの壊し方はなくなった（共通コアのテストが見る。台帳 XR-030）。評価器の `noteHeapWrite()` の知らせ忘れの壊し方は残る
- マニュアル（日本語・英語）の深さの上限を 2,000 段に直した
