# ADR-023: スレッド（扱う範囲と見せ方の案）

- ステータス: 採用（2026-12-12、田中さんが ★1〜4 を案のとおりに決めた。★2 は案 a。実装はまだで、段階ごとに、この ADR の追記・利用者に見える例・テストを足す）
- 日付: 2026-12-12
- 台帳: XR-053（スレッドを Java・Python・C++ にも足すかを決める。Go・Rust は動く）

## 背景

いまは `Thread` が `cannot find symbol` で止まる（`docs/library.md` の Known Limitations）。Java はスレッドを授業で扱うことが多く、開発でも `ExecutorService`・`synchronized`・`AtomicInteger` はよく使う（2026-12-12 の田中さんの方針で、開発でよく使うものも扱う側に数える）。

共通コアと画面は、実行の流れを複数持って描ける（共通コアの `flows.js` の `FlowRecorder`：`addFlow`・`updateFlow`・`switchFlow`。画面の実行トレース・ライフタイム・状態・メモリのビューが流れごとに描く）。Go（ADR-009：ゴルーチン）と Rust（ADR-019・022：`thread::spawn`）が同じ口に乗っている。

**Java の評価器はすでにジェネレーター**（ADR-013・016。子の評価を `yield` で駆動役に渡す）なので、どの式の途中でも止まって、ほかの流れに移って、あとで続けられる。Rust が「全部をジェネレーターに書き換えるのは大きすぎる」として選ばなかった形（Rust ADR-022 の案 A）が、Java では今のまま使える。互いを待ち合う形（生産者と消費者・`wait`／`notify`）も動かせる。

### 本物（OpenJDK 21）で確かめたこと

```java
static int count = 0;
static int safe = 0;
static synchronized void inc() { safe++; }
// 2 つのスレッドが count++ と inc() を 10 万回ずつ
a.start(); b.start(); a.join(); b.join();
System.out.println(count + " " + safe);   // 197365 200000（count は毎回変わる。safe は必ず 200000）
System.out.println(a.getName() + " " + b.getName() + " " + Thread.currentThread().getName());   // Thread-0 Thread-1 main
new Thread(() -> { throw new RuntimeException("boom"); })   // start・join すると
// 標準エラーに Exception in thread "Thread-2" java.lang.RuntimeException: boom（main は続き、終わりのコードは 0）
```

- スレッドの名前は作った順に `Thread-0`・`Thread-1`…（`main` は `main`）
- スレッドの中の捕まえない例外は、そのスレッドだけを終わらせ、`main` は続く
- **`main` が終わっても、ほかのスレッド（デーモンでないもの）が終わるまで JVM は終わらない**（Go・Rust と違う）
- 出力の順・`count++` の結果は、実行ごとに変わる（決まった順はない。Go の `GOMAXPROCS=1` のような、順を決める設定も本物にない）

## 決定（★は田中さんが決めた所）

### ★1 切り替える順：既定は「止まる所だけ」（Go・Rust と同じ）

- 動いているスレッドは、止まる所まで動き続ける。止まる所：`join`（相手がまだ終わっていない）・`Thread.sleep`・`synchronized` の鍵を取れない・`wait`・（段階 2 の）`Future.get`・`CountDownLatch.await`・スレッドの終わり
- `start()` は流れを足すだけで、切り替えない。止まったら、動ける流れのうち**待っていた時間のいちばん長いもの**（作った順・待ちが解けた順の列の先頭）へ移る。いつも同じ順なので、ステップ実行で何度戻っても同じ
- `Thread.sleep(ms)` は仮の時計（本当には待たない。全員が止まったら時計を進め、起きる時刻の順に動かす。Go ADR-009 と同じ）
- `main` が終わったら、残りのスレッドを動かし、全部終わってから終わる（本物と同じ）
- 全員が待っていて誰も動けない（デッドロック）：本物は止まったまま返らないので、日本語の説明（どのスレッドが何を待っているか）で終わる

### ★2 データ競合（`count++` が失われる）の見せ方：案 a

既定の「止まる所だけ」では、`count++` は失われない（上の例は 200000 になる）。本物で毎回変わるのは、`count` を読んでから書くまでの間に、ほかのスレッドが割り込むため。

- **案 a（採用）**：既定の順はそのままにし、Go ADR-009 の「競合の候補の印」と同じく、2 つのスレッドが同期（`synchronized`・`join`・`start`・`Atomic…`）による「先に起きた」の関係なしに同じフィールドを読み書きした組に印を付ける（状態のビューにすでに口がある）。「結果が正しくても危ない」ことを見せる
- **案 b**：設定で「式ごとに切り替える」を選べるようにし、`count++` の読みと書きの間で割り込む様子を見せる（値が失われる）。画面の設定を足すので、下書きと別の ADR が要る。本物にない順なので、本物とは比べない
- **決めたこと**：案 a を段階 1 に入れる。案 b は段階 1 のあとで要るかを決める

### ★3 扱う範囲（段階に分ける）

| 段階 | 扱うもの | 理由 |
|---|---|---|
| 1 | `Thread`（`new Thread(ラムダ)`・`Runnable`・`extends Thread` の `run`）、`start`・`join`・`Thread.sleep`・`Thread.currentThread().getName()`・`getName`・`isAlive`、`synchronized`（メソッド・ブロック）、`AtomicInteger`（`incrementAndGet` など）、スレッドの中の捕まえない例外 | 授業の定番（スレッドを作る・待つ・競合と `synchronized`） |
| 2 | `ExecutorService`（`Executors.newFixedThreadPool`・`submit`・`Future.get`・`shutdown`・`awaitTermination`）、`CountDownLatch`、`ConcurrentHashMap`、`ReentrantLock`、`wait`／`notify`／`notifyAll` | 開発でよく使う（2026-12-12 の方針）。生産者と消費者の題材 |
| 扱わない | `volatile` の見え方の違い（メモリモデル）、`parallelStream`、`CompletableFuture`、仮想スレッド、`Timer`、スレッドの優先度・`interrupt` | メモリモデルは決まった順の実行では再現できない。`CompletableFuture`・仮想スレッドは段階 2 のあとで、要るかを改めて決める |

### ★4 見せ方

- **流れの見出しは本物の名前**：`main`・`Thread-0`・`Thread-1`（本物の `getName()` と同じで、もともと区別できる。Rust ADR-022 の見出し 3 と同じ考え）。`setName`・`new Thread(r, "worker")` の名前もそのまま見出しにする
- **止まっているスレッドの変数も描く**（言語プロファイルに `flowStacks: true`。Go・Rust と同じ）：スレッドが動いている間も `main` の変数と、共有しているオブジェクトへの矢印が見える
- `synchronized` の鍵：状態のビューの「待っているもの」に「鍵（`Counter@1`）」のように出す。鍵を持っているスレッドは、オブジェクトのビューに印を付けるかを段階 1 の設計で決める（画面を変えるなら下書きを付ける）
- 実行トレース・ライフタイム・呼び出しツリーは、写した画面がスレッドごとに描く（変えない）

## 本物との比べ方

- 出力の順まで比べるのは、順が同期（`join`・`synchronized`・`wait`／`notify`・`CountDownLatch`）で決まる例だけ。同期のない順に頼る例は、Go と同じく名前に `_anyorder` を付けて、行を並べ替えて比べる。エンジンの順の規則は、単体のテストで確かめる
- 変数の状態の変化（JDI）：JDI はスレッドごとにステップの出来事を受け取れるので、スレッドごとの変化の列を比べる（共有するフィールドの値は、割り込みの順で変わるので比べない）。道具の作り方は段階 1 の設計で決める
- 競合の候補（★2 の案 a）は、本物に Go の `-race` に当たる道具がないので、決めた例（`count++` を 2 つのスレッドで）で印の位置をテストにする

## 影響（段階 1 の実装で）

- `src/engine/java-debugger.js`：記録を `FlowRecorder` に替える（流れを足さないプログラムのトレースは変わらない。test:dom で確かめる）
- `src/engine/interpreter.js`：スレッドごとの駆動役（ジェネレーター）と、止まる所での切り替え。`synchronized` の鍵
- `src/lang/java.js`：`flowLabel`・`flowStacks`
- 共通コア・画面：変えない見込み（変える必要が出たら、台帳 XR-053 に書き足してから作業ブランチに足し、タグを上げる）
- サンプル・マニュアル：スレッドの題材（2 つのスレッドの `join`・`synchronized` の数え上げ・生産者と消費者）
