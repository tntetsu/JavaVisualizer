# ADR-023: スレッド（扱う範囲と見せ方の案）

- ステータス: 採用（2026-12-12、田中さんが ★1〜4 を案のとおりに決めた。★2 は案 a。段階 1 は同じ日に、追記の ★5〜★7 を案 a で決めて実装した。段階 2 は、追記の ★8〜★10 を同じ日に案 a で決めた）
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

## 追記：段階 1 の設計（2026-12-12。田中さんが ★5〜★7 を案 a で決めた。実装した）

### 本物（OpenJDK 21）で確かめたこと（追加）

- `extends Thread` のスレッドも、作った順の名前（`Thread-2`）。`getState()` は、待っていなければ `RUNNABLE`、終われば `TERMINATED`
- スレッドの中の捕まえない例外は、標準エラーに `Exception in thread "Thread-3" java.lang.RuntimeException: boom` とスタックの行を出し、そのスレッドだけが終わる。`main` は続き、終わりのコードは 0
- `Thread.sleep`・`join` は検査例外 `InterruptedException` を投げうるので、`throws InterruptedException` か `try` が要る（ないと javac は `unreported exception InterruptedException; must be caught or declared to be thrown`）

### 利用者に見える例

1. **止まる所だけで切り替える**：

   ```java
   Thread a = new Thread(() -> System.out.println("A"));
   Thread b = new Thread(() -> System.out.println("B"));
   a.start(); b.start();
   System.out.println("main waits");
   a.join(); b.join();
   System.out.println("done");
   ```

   出力は、いつも `main waits`・`A`・`B`・`done` の順（`start()` では切り替えず、`main` が `a.join()` で止まったら、待っていた時間のいちばん長い `Thread-0` が動く）。本物はこの 3 行の順が実行ごとに変わるので、本物とは行を並べ替えて比べる
2. **見出しと待ち**：状態のビューに、動いているスレッド（`main`）と止まっているスレッド（`Thread-0`・`Thread-1`）が本物の名前で並ぶ。止まっているスレッドには、本物の `getState()` の名前と、何を待っているかを出す（`WAITING (join Thread-0)`・`TIMED_WAITING (sleep 100 ms)`・`BLOCKED (lock Counter@1b6d3586 held by Thread-0)`。画面は待ちの説明を `waiting: …` と英語の 1 行で出す（Go の `sync.Mutex.Lock` と同じ）ので、説明も本物の名前の短い英語にした）。止まっているスレッドの変数も描く。メモリのビューで、スレッドのオブジェクトの箱の見出しは `Thread[Thread-0]`（型の名前にスレッドの名前を添える）
3. **`synchronized` と競合の候補**：2 つのスレッドが `count++`（同期なし）と `inc()`（`synchronized`）を 3 回ずつ行うと、結果はどちらも 6（止まる所だけで切り替えるので、値は失われない）。ただし `count`（static フィールド。画面では `Main.count`）には競合の候補の印（⚠）が付き、状態のビューに、ぶつかった 2 つの行が出る。`safe` には付かない
4. **スレッドの中の例外**：本物と同じく、出力に `Exception in thread "Thread-0" java.lang.RuntimeException: boom` を出し、そのスレッドだけが終わって `main` は続く
5. **デッドロック**：2 つのスレッドが 2 つの鍵を逆の順で取り合うと、本物は止まったまま返らない。ここでは「どのスレッドも進めません（デッドロック）。Thread-0 は Object@… の鍵、Thread-1 は Object@… の鍵を待っています」で終わる（英語表示は `deadlock: no thread can proceed (Thread-0 waits for the lock of Object@…; …)`）
6. **`main` が先に終わっても**、ほかのスレッドが終わるまで動かしてから終わる（本物と同じ）
7. **組み込みのメソッドが呼ぶラムダ式の中で止まる**（★5 案 a）：`threads.forEach(t -> { try { t.join(); } catch (InterruptedException e) { } })` は、まだ終わっていないスレッドを待つ所で「組み込みのメソッド（forEach・ストリームなど）が呼ぶラムダ式の中では、まだスレッドを止められません（for 文で書き直します）」で止まる。`threads.forEach(Thread::start)` は止まらないので動く

### 決めたこと

- **しくみ**：Go の `Scheduler` と同じ形（スレッドごとに駆動役 `Trampoline` を持ち、止まる所で合図を `yield` して切り替える）。列は 1 本の先入れ先出し（★1）。記録は共通コアの `FlowRecorder`（流れを足さないプログラムのトレースは今と同じ。test:dom で確かめる）。言語プロファイルに `flowStacks: true` と見出し（本物の名前）
- **鍵**：オブジェクト（`synchronized` メソッドは `this`、`static synchronized` はクラス、`synchronized (obj)`）ごとに、持っているスレッドと回数（同じスレッドは入り直せる）と待っている列。鍵を手放したら、待っている列の先頭を動ける列に戻す
- **競合の候補**：Go の `race.js`（ベクトル時計）を写す。同期は `start`（作った側の時計を渡す）・`join`（終わったスレッドの時計を受け取る）・鍵（手放すときに置き、取るときに受け取る）・`AtomicInteger`。追う場所は static フィールドとオブジェクトのフィールド（ローカル変数はスレッドをまたげない）
- **`InterruptedException`**：検査例外として足す（`interrupt` は扱わないので、実際には投げない）
- **本物との比べ方**：出力は、同期で順が決まる例は順まで、決まらない例は名前に `_anyorder` を付けて並べ替えて比べる。変数の状態の変化（JDI）は、`TraceStates.java` をスレッドごとのステップに広げ、スレッドごとの変化の列を比べる（共有するオブジェクトの中身は、割り込みの順で変わるので比べない）

### ★5 組み込みのメソッドが呼ぶラムダ式の中で止まる形（決定：案 a）（`list.forEach(x -> { … t.join(); })`）

組み込みのメソッド（`forEach`・ストリーム・`sort` の比べ方など）がラムダ式を呼ぶ所は、駆動役を入れ子に回している（ADR-013・016）ので、その中では止まれない（Go も同じ）。

- **案 a（勧める）**：その中で止まる操作（`join`・`sleep`・取れない鍵）をしたら、「組み込みのメソッドが呼ぶラムダ式の中では、まだスレッドを止められません（for 文で書き直します）」のエラーで止める。待たずに済む場合（相手がもう終わっている `join`・空いている鍵）は止めないので、そのまま動く
- 案 b：入れ子の駆動役もスケジューラーに乗せる（`forEach` などを評価器の中で書き直す）。範囲が大きく、段階 1 には重い

### ★6 競合の候補の言葉（画面の文言が「ゴルーチン」。決定：案 a）

画面の印の説明は「データ競合の候補：ほかのゴルーチンが同期なしで読み書きする」と Go の言葉で書いてある（`JSVisualizer-multilang` の `i18n.js`）。

- **案 a（勧める）**：言語プロファイルで言葉を差し替えられるようにし（`flowNoun: 'スレッド'` のような欄）、Java は「スレッド」と出す。**口の名前は `messages`（2026-12-12 に `uiText` から改めた）**：RsVisualizer が自分の画面の写しに同じ口をもう作っている（P9-006。`i18n.js` の `setMessages`、`lang/index.js` の `setLanguage` がプロファイルの `messages`（`{ ja: { キー: 文面 }, en: {…} }`、省略できる）を渡す）ので、作業ブランチにも同じ名前・同じ形で足す（RsVisualizer が土台を取り込み直すとき、自分の変更を外せる）。画面（作業ブランチ）に足すので、台帳 XR-053 に書き足してから作業ブランチに足し、タグを上げる。JS・Python・Go の画面は変わらない（test:dom と、PyVisualizer の画面の比べる道具で確かめる）
- 案 b：画面を変えず、Java でも「ゴルーチン」のまま出す（誤った言葉が出る）

### ★7 鍵を持っているスレッドの印（決定：案 a）

- **案 a（勧める）**：段階 1 では、状態のビューの待ちの説明（`BLOCKED：鍵（Counter@1）を待っている`。持っているスレッドの名前も添える）だけにし、オブジェクトのビューには印を付けない（画面を変えない）
- 案 b：メモリのビューで、鍵を持たれているオブジェクトに錠の印と持ち主の名前を付ける（画面を変えるので、下書きを付ける）

### 実装で決めたこと（2026-12-12）

- **扱うもの**：`new Thread(Runnable)`・`new Thread(Runnable, 名前)`・`new Thread(名前)`・`new Thread()`・`extends Thread`（`super(名前)`）、`start`・`join`・`join(ミリ秒)`・`run`・`getName`・`setName`・`isAlive`、`Thread.sleep`・`Thread.currentThread()`（`extends Thread` のクラスの中では修飾なしの `getName()`・`sleep(…)` も）、`Thread::start` などのメソッド参照、`synchronized` のメソッド（`static` はクラスの鍵）と文、`AtomicInteger`（`java.util.concurrent.atomic`。`get`・`set`・`incrementAndGet` など 12 個）、`InterruptedException`・`IllegalThreadStateException`（2 回目の `start()`）
- **名前**：名前を渡さずに作ったスレッドだけが、作った順に `Thread-0`・`Thread-1`…を使う（名前を渡したスレッドは番号を使わない。本物と同じ）。`Thread` の `toString()` は `Thread[#番号,名前,5,main]`（番号は本物では JVM の中のスレッドの数で変わるので、ここでは作った順）
- **スレッドの中の例外**：出力に `Exception in thread "Thread-0" java.lang.RuntimeException: boom` を、標準エラーとして書く（スタックの行は書かない。`main` の例外と同じ）
- **画面**：言語プロファイルに `flowLabel`（本物の名前）・`flowStacks: true`・`messages`（★6 の差し替え。「データ競合の候補」「このスレッドだけに止まる」「start() し、まだ動いていない」の 3 つ）。画面が `messages` を読むのは作業ブランチに足してから（台帳 XR-053）で、それまでは画面の言葉のまま（「ゴルーチン」「go 文」）
- **本物との比べ方**：出力の比較（`tests/oracle.test.js`）は、ほかのスレッドの例外の 1 行も比べ、名前に `_anyorder` のあるプログラムは行を並べ替えて比べる。変数の状態の変化（`tests/tools/TraceStates.java`）は、スレッドごとに行単位のステップをし、main 以外の変化に「スレッド名|」を付け、比べる側（`tests/line-state.test.js`）はスレッドごとの列を比べる。スレッドが書き換える物は static フィールドに置く（static フィールドは比べない）
- **サンプル**：`samples/36_threads.java`（2 つのスレッドが `sleep` で入れ替わり、`synchronized` と競合の候補の印を見せる）

## 追記：段階 2 の設計（2026-12-12。田中さんが ★8〜★10 を案 a で決めた。実装した）

範囲は ★3 の表の段階 2（`ExecutorService`・`Future`・`CountDownLatch`・`ConcurrentHashMap`・`ReentrantLock`・`wait`／`notify`／`notifyAll`）。しくみは段階 1 のスケジューラー（止まる所だけで切り替え、列は先入れ先出し）にそのまま足す。

### 本物（OpenJDK 21）で確かめたこと

- `Executors.newFixedThreadPool(2)` のスレッドの名前は `pool-1-thread-1`・`pool-1-thread-2`（プールを作るたびに `pool-2-…`）。`newSingleThreadExecutor()` も同じ名前の付け方。タスクを `submit` するたびに、スレッドの数が上限になるまで新しいスレッドを作る（空いているスレッドがあっても作る）
- `submit(() -> 42)` は `Callable`（`Future<Integer>`）、`submit(() -> System.out.println(…))` は `Runnable`（`get()` は `null`）
- タスクの中の例外は、その場では何も出さず、`get()` が `ExecutionException` に包んで投げる（`getMessage()` は `java.lang.IllegalStateException: bad`、`getCause()` は元の例外）
- `shutdown()` を呼ばないと、`main` が終わってもプールのスレッドが仕事を待ち続け、**プログラムは終わらない**
- `shutdown()` の後の `submit` は `RejectedExecutionException`。`awaitTermination` は終われば `true`
- `notify()` は待ち始めた順に起こす。`notifyAll()` の後に鍵を取る順は、本物（HotSpot）では待ち始めた順の決まった並びにならない（4 つで w0・w3・w2・w1。実装の細部）
- 鍵を持たずに `wait`・`notify` を呼ぶと `IllegalMonitorStateException: current thread is not owner`。持っていない `ReentrantLock` の `unlock()` は同じ例外（メッセージは `null`）
- `ConcurrentHashMap` を繰り返す順は、同じキーでも `HashMap` と違う（表を広げるときの並べ直しが違う）
- `toString()`：`CountDownLatch@…[Count = 2]`、`ReentrantLock@…[Unlocked]`・`[Locked by thread main]`

### 利用者に見える例

例 1〜5・★8・★9 と、`submit` のラムダ式の見分け方は `tests/adr-examples.test.js` の「ADR-023 例 8〜15」（直す前のコードで 8 つとも失敗することを確かめた）。

1. **プール**：`Executors.newFixedThreadPool(2)` に 3 つのタスクを `submit` すると、状態のビューに `pool-1-thread-1`・`pool-1-thread-2` が並び、3 つ目のタスクは先に空いたスレッドが受け取る。仕事のないスレッドの待ちは `WAITING (task queue of pool-1)`
2. **`Future.get`**：まだ終わっていないタスクの `get()` で `main` が止まり、待ちは `WAITING (Future of pool-1-thread-1)`（タスクをまだどのスレッドも受け取っていない間は `WAITING (Future)`）。タスクの中の例外は `get()` の所で `ExecutionException` として出る
3. **生産者と消費者（`wait`／`notify`）**：`synchronized` の中の `wait()` で、鍵を手放して止まる（待ちは `WAITING (wait on Object@…)`）。`notify()` で起きたスレッドは、鍵を取り直してから続く（取り直すまでの待ちは `BLOCKED (lock Object@… held by main)`）
4. **`CountDownLatch`**：`await()` の待ちは `WAITING (latch, count = 2)`。`countDown()` で 0 になると、待っていたスレッドがみな動ける列に入る
5. **競合の候補**：`ConcurrentHashMap`・`ReentrantLock`・`CountDownLatch`・`Future.get` を通した読み書きには、競合の候補の印が付かない（同期として扱う）。`HashMap` を 2 つのスレッドから同期なしで書くと、変数に印が付く

### ★8 `shutdown()` を忘れたプログラム（決定：案 a）

本物は終わらない（上）。ここでは、`main` とほかのスレッドがみな終わり、プールのスレッドが仕事を待っているだけになった所で決める。

- **案 a（勧める）**：エラーで止める。「プール pool-1 の `shutdown()` を呼んでいないので、本物のプログラムはここで終わらず待ち続けます」（英語は `the program does not terminate: pool-1 was not shut down`）。デッドロックと同じ扱いで、忘れていることに気づける
- 案 b：何も言わずに終える（本物と違う終わり方を黙って見せる）

### ★9 `notifyAll()` の後に動く順（決定：案 a）

- **案 a（勧める）**：待ち始めた順（先入れ先出し。段階 1 の列と同じ規則）。本物の並びは実装の細部で、言語が決めていないので写さない。出力の順がこれで決まるテストの題材は、名前に `_anyorder` を付けて比べる
- 案 b：HotSpot の並び（最初の 1 つ、そのあと逆順）を写す。本物と出力の順までそろうが、JDK の版で変わりうる

### ★10 `ConcurrentHashMap` を繰り返す順（決定：案 a）

- **案 a（勧める）**：本物の表を写す（`HashMap` と同じく `src/engine/maps.js` に足す。広げるときの並べ直しを本物の `transfer` と同じにする）。本物と多くのキーで比べるテストを作る（ADR-009 と同じ）
- 案 b：`HashMap` と同じ順にする（本物と順が違う。表示と出力が本物と合わない）

### 決めること以外（案のまま進める所）

- **扱う書き方**：`Executors.newFixedThreadPool(n)`・`newSingleThreadExecutor()`、`submit`（`Runnable`・`Callable`）・`execute`・`shutdown`・`awaitTermination`・`isShutdown`・`close()`（JDK 19 から。try-with-resources で `shutdown` と待つこと）、`Future` の `get`・`isDone`、`CountDownLatch` の `countDown`・`await`・`getCount`、`ReentrantLock` の `lock`・`unlock`・`tryLock`・`isLocked`、`Object` の `wait`・`notify`・`notifyAll`、`ConcurrentHashMap`（`HashMap` のメソッドと `merge`・`compute` など）
- **静的な検査**：`submit` のラムダ式が値を返すかで `Callable` と `Runnable` を分ける（javac と同じ）。`get`・`await`・`wait` は検査例外（`InterruptedException`・`ExecutionException`）を投げうる
- **★5 の制限は残る**：`futures.forEach(f -> f.get())` のように、組み込みのメソッドが呼ぶラムダ式の中で待つ形はエラー（for 文で書く）。タスクの本体（`submit` に渡したラムダ式）はそのスレッドの駆動役で動くので、中で待ってよい
- **本物との比べ方**：段階 1 と同じ（出力と、スレッドごとの変数の状態の変化）。JDI 側は `pool-…` のスレッドもスレッドごとに追い、JDK の中のフレーム（`ThreadPoolExecutor` など）は比べない
- **サンプル**：生産者と消費者（`wait`／`notify`）を 1 本、プールと `Future` を 1 本足す

### 実装で決めたこと（段階 2。2026-12-12）

- **扱うもの**：`Executors.newFixedThreadPool(n)`・`newSingleThreadExecutor()`、`ExecutorService` の `submit`・`execute`・`shutdown`・`isShutdown`・`isTerminated`・`awaitTermination(時間, TimeUnit)`・`close()`、`Future` の `get()`・`get(時間, TimeUnit)`（時間切れは `TimeoutException`）・`isDone()`、`Callable`（自作のクラスで実装してもよい）、`CountDownLatch` の `countDown`・`await`・`await(時間, TimeUnit)`・`getCount`、`Lock`／`ReentrantLock` の `lock`・`unlock`・`tryLock`・`isLocked`・`isHeldByCurrentThread`・`getHoldCount`（入れ子で取れる）、`Object` の `wait()`・`wait(ミリ秒)`・`notify()`・`notifyAll()`、`ConcurrentHashMap`、`TimeUnit` の定数、例外 `ExecutionException`・`TimeoutException`・`RejectedExecutionException`・`IllegalMonitorStateException`
- **プール**：`execute` に渡したタスクの例外は、そのスレッドの例外として 1 行を書き（`Exception in thread "pool-1-thread-1" …`）、スレッドは終わって、代わりのスレッドを作る（本物と同じ。次のスレッドの番号が進む）。`submit` のタスクの例外は `Future` に入れて、何も書かない。`close()`（try-with-resources）は `shutdown()` して終わるまで待つ。状態のビューのプールの箱には、`state`・`poolSize`・`queuedTasks`・`completedTasks` を見せる（本物の `toString()` の中身と同じ）
- **★8**：`main` とほかのスレッドがみな終わり、待っているのがみな仕事を待つプールのスレッドだけになった所でエラー。文面は「プール pool-1 の shutdown() を呼んでいないので、本物のプログラムはここで終わらず、プールのスレッドが仕事を待ち続けます（使い終わったら shutdown() を呼びます）」（英語は `the program does not terminate: pool-1 was not shut down`）
- **競合の候補**：段階 1 のフィールドに加えて、コレクション（リスト・対応表・集合）のメソッドの呼び出しも、そのコレクションを入れた変数の読み書きとして知らせる（`get`・`size` などは読み、`put`・`add` などは書き）。`ConcurrentHashMap` の操作・`ReentrantLock`・`CountDownLatch`・`Future.get`・`wait`／`notify` は同期として扱う（前の操作が後の操作より先に起きたと数える）
- **★10**：`ConcurrentHashMap` の表は `src/engine/maps.js` に、本物の `transfer`（同じ側へ行く後ろの続き `lastRun` はそのまま、その前の要素は先頭に足す）と `tryPresize`（`putAll`・コピーのコンストラクター）を写した。`tests/chm.test.js`（`tests/tools/ChmEcho.java`）が、多くのキーの数と入れ方で本物と繰り返しの順を比べる。キー・値の `null` は `NullPointerException`
- **静的な検査**：`submit` のラムダ式は、本体の型が `void` なら `Runnable`（`Future<?>`）、そうでなければ `Callable`（`Future<T>`）。`Runnable` の本体が検査例外を投げると、javac と同じ `unreported exception …`。あわせて、**段階 1 までの誤りを直した**：ラムダ式の本体の検査例外を、外側のメソッドの `throws` で許していた（本物はラムダ式のインターフェースのメソッドの `throws` だけで決まる。`new Thread(() -> Thread.sleep(10))` は、`main` が `throws InterruptedException` でもコンパイルエラー）
- **try-with-resources の `close()`**：その中で待てるように（プールの `close()`）、同じスレッドの駆動役で呼ぶようにした（それまでは入れ子の駆動役で、待てなかった）
- **本物との比べ方**：JDI 側（`tests/tools/TraceStates.java`）は、`ExecutorService`・`Future` を `<ExecutorService>`・`<Future>`、`CountDownLatch` を `CountDownLatch(数)`、`ConcurrentHashMap` を本物の表から読んだ `{k=v, …}` と書く。**段階 1 の比べる道具の誤りを直した**：最初の `start()` の前のイベントを流れ 0 と数えていた（`main` の流れ 1 に入れる）
- **サンプル**：`samples/37_producer_consumer.java`（`wait`／`notify`）、`samples/38_thread_pool.java`（プールと `Future`）

## 追記：インタープリター単体（java-interpreter 0.1.3）でのスレッド（2026-12-13）

段階 1・2 は画面のサイトでは動いたが、インタープリター単体（[ADR-017](ADR-017-interpreter-library.md)）の 0.1.2 には入っていなかった。0.1.3 に入れるにあたり、スレッドの誤りが `run` の結果でどうなるかを確かめた。**直す前は、デッドロックと `shutdown()` 忘れが `internal-error`（エンジンの誤り）になり、`lang: 'en'` でも文面が日本語のままだった**。

### 決めたこと

| 起きたこと | `status` | `error.type` | `error.message`（`'en'`） | `error.line` |
|---|---|---|---|---|
| デッドロック（どのスレッドも進めない） | `runtime-error` | `'Deadlock'` | `deadlock: no thread can proceed (main waits for the lock of Object@…; Thread-0 waits for the lock of Object@…)` | 最後に動いていた所 |
| `shutdown()` を忘れたプール（★8） | `runtime-error` | `'PoolNotShutdown'` | `the program does not terminate: pool-1 was not shut down` | プールを作った所（`Executors.newFixedThreadPool(2)`） |
| `main` 以外のスレッドの捕まえられなかった例外 | （止めない） | — | — | — |

- **Go にそろえた**：go-interpreter（GoVisualizer ADR-012）は、デッドロックを `runtime-error`・`'Deadlock'`、位置を最後に動いていた所にしている。Java も同じにした。どちらも学習者のプログラムの誤り（自動採点で「ツールの誤り」と分けられるよう、`internal-error` にはしない）。`'en'` の文面だけは違う：Go には本物の文面（`fatal error: all goroutines are asleep - deadlock!`）があるが、本物の Java は止まったまま何も書かないので、画面の英語表示と同じ文を使う
- **`'PoolNotShutdown'` は Java だけ**：本物は終わらない（Go には当たるものがない）。デッドロックと同じく「本物は止まったまま」の誤りなので、同じ `runtime-error` にし、種類の名前で分ける。位置は、どのプールかが分かる「作った所」（最後に動いていた所は `main` の終わりで、手がかりにならない）
- `'Deadlock'`・`'PoolNotShutdown'` は Java の例外のクラスの名前（`java.lang.…`・`Main$E`）と重ならない名前にした（ドットも `$` もない。ただし、利用者がパッケージのない同じ名前の例外のクラスを作ったときは区別できない）
- **ほかのスレッドの例外**：本物と同じく、そのスレッドだけが終わり、`main` は続く。`main` がふつうに終われば `status` は `'ok'`（本物の終了コードも 0）。例外の 1 行は、本物と同じく標準エラーに書くものなので、結果の新しい欄 **`stderr`**（標準エラーの行）に入れ、`output` は標準出力の行だけにした（Go の `stderr` と同じ形。0.1.2 まではスレッドがなく、標準エラーに書くものもなかったので、`output` の意味は変わらない）。`consoleLogs` の断片には `level`（`'log'`・`'error'`）がもとからあったので、説明に載せた
- **流れ（`flows`）は Go と同じ形で見せる**：イベントの `flow`（動いているスレッドの番号。1 が `main`）は 0.1.2 から `traceToJSON` が書いていた（説明に載せていなかった）。`flows`（すべてのスレッドの `{ id, name, kind, state, wait, createdAt, loc, callStack }`）と `races`（データ競合の候補 `{ variable, write, loc, flow, prev }`）も、Go の go-interpreter と同じ欄の名前・同じ形で書く。結果にも `races`（見つけたイベントの位置 `atIndex` つき）、`traceToJSON(trace, { flows: false })`、CLI の `--no-flows` を足した（どれも Go と同じ）。違いは中身だけ：`name` は本物の `getName()`（`Thread-0`・`pool-1-thread-1`）、`kind` は `'main'`・`'thread'`、`wait` は画面と同じ短い英語（`WAITING (join Thread-0)`）。Go の `comm`（チャネルの受け渡し）は Java にはない
- **`createDebugger` は今のイベントのスレッドのもの**：`getCallStack()`・`getVariables()` は今動いているスレッドのもの（Go と同じ）。止まっているスレッドは `getCurrentEvent().flows` で読む
- **版は PATCH（0.1.3）**：欄を足しただけで、約束した欄の形は変えていない（ADR-017 決定 4・版の付け方）

### 確かめる中で見つけて直したこと

1. **`repr` が、プール・`Future`・`CountDownLatch` の値で落ちた**（ソースの上だけ。0.1.2 にはスレッドがなかった）：トレースの値は写しで、写しには隠れた状態（`__pool` など）が写っていなかった。写すときに、`toString()` が読む分だけを写した時点の値で持たせた（`values.js` の `javaCloneHook`）。写しは中身が前のイベントと同じなら使い回される（共通コアの `SnapshotSharer`）ので、フィールドと一緒に変わる状態だけを持たせる。スレッドの番号と、終わったか（`toString()` のグループ）はフィールドと一緒に変わらないので、写しの `repr` は `Thread[#?,Thread-0,5,main]` にした（番号は、ハッシュの数と同じく `?`）。`ReentrantLock` の持ち主は、写したフィールド `owner` で読む
2. **終わったスレッドの `toString()`** は、本物では `Thread[#31,worker,5,]`（グループが `null` になり空）だった。こちらは `5,main` のままだった。直して、`tests/cases/threads_tostring_done.java` で本物と比べる

### `main` の例外の後も、ほかのスレッドを最後まで動かす（0.1.5。2026-12-13、田中さんの指示）

- 0.1.3・0.1.4 では、`main` が捕まえられなかった例外で終わると、そこで実行を終えていた（ほかのスレッドは動かなかった）。本物は、ほかのスレッドが終わるまで動かしてから終わる（出力は例外の 1 行のあとにもほかのスレッドの出力が続き、終了コード 1）。田中さん「main の例外のときもほかのスレッドを最後まで動かしてください」
- **決めたこと**：スケジューラー（`threads.js` の `run`）が `main` の例外を取っておき、ほかのスレッドを最後まで動かしてから、その例外を投げる。結果は今までと同じ `runtime-error`（`main` の例外の種類・文面・行）。ほかのスレッドが残っていないとき、Java の例外でないもの（上限・まだ対応していない形）は、今までどおりその場で投げる（スレッドのないプログラムのトレースは変わらない）
- **ほかのスレッドが進めなくなったとき**：本物は終わらない（`main` の例外の 1 行を標準エラーに書いたまま止まる）。こちらは `'Deadlock'`（・`'PoolNotShutdown'`）で終え、`main` の例外の 1 行は `stderr` に入れる（ほかのスレッドの例外と同じ形）
- **画面**：エラーの説明（下の赤い欄）は `main` の例外のまま（行も例外の所）。トレースは、`main` の例外の後にほかのスレッドのイベントが続き、最後のステップはほかのスレッドの終わり。呼び出しのスタックの欄では、`main` は `done` と出る

### 利用者に見える例

例は `tests/adr-examples.test.js` の「ADR-023 追記（ライブラリ）例 1〜6」（直す前のコードで 6 つとも失敗することを確かめた。例 6 は 0.1.5 で足した）。本物との比べは `tests/cases/uncaught_main_with_thread.java`（出力・例外・スレッドごとの変数の状態）。

1. **デッドロック**：2 つのスレッドが 2 つの鍵を逆の順で取り合うプログラムを `run` すると、`status` は `'runtime-error'`、`error.type` は `'Deadlock'`、英語の `error.message` は `deadlock: no thread can proceed (main waits for the lock of Object@…; Thread-0 waits for the lock of Object@…)`、`error.line` は最後に動いていた行。`lang: 'ja'` では「どのスレッドも進めません（デッドロック）。…」
2. **`shutdown()` 忘れ**：`ExecutorService ex = Executors.newFixedThreadPool(2);` に `submit` して `get()` し、`shutdown()` を呼ばないと、`output` は `['3']`、`status` は `'runtime-error'`、`error.type` は `'PoolNotShutdown'`、`error.line` はプールを作った行
3. **ほかのスレッドの例外**：`Thread-0` の中で `a[5] = 1;`（長さ 2）をし、`main` が `join` して `after` を出すと、`status` は `'ok'`、`output` は `['after']`、`stderr` は `['Exception in thread "Thread-0" java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 2']`
4. **流れと競合の候補**：2 つのスレッドが `synchronized` の `inc()` と同期なしの `unsafe++` を 3 回ずつ行うと、`output` は `['6']`、結果の `races` は `Main.unsafe` の 1 件（`flow` 3 の読みと、`flow` 2 の書き）。`traceToJSON` のイベントの `flows` には `main`・`Thread-0`・`Thread-1` が並び、`main` が `a.join()` で待つ間は `main` の `wait` が `'WAITING (join Thread-0)'`。スレッドのないプログラムのイベントには `flow`・`flows` が付かない
5. **値の `repr`**：プール・`Future`・`CountDownLatch`・`ReentrantLock` の変数の値を `repr` すると、本物の `toString()` と同じ形（`java.util.concurrent.ThreadPoolExecutor@?[Running, pool size = 1, active threads = 0, queued tasks = 0, completed tasks = 1]`・`java.util.concurrent.FutureTask@?[Completed normally]`・`java.util.concurrent.CountDownLatch@?[Count = 1]`・`java.util.concurrent.locks.ReentrantLock@?[Locked by thread main]`）。スレッドは `Thread[#?,Thread-0,5,main]`
6. **`main` の例外の後**（0.1.5）：`Thread-0` が `Thread.sleep(100)` の後に `worker done` を出し、`main` が `main start` を出してから `a[2] = 5;`（長さ 2）をすると、`output` は `['main start', 'worker done']`（本物と同じく、`main` の例外の後に `worker done` が出る）、`status` は `'runtime-error'`、`error.type` は `'java.lang.ArrayIndexOutOfBoundsException'`、`error.line` は `a[2] = 5;` の行。画面の出力の欄にも 2 行とも出て、エラーの説明は `main` の例外。ほかのスレッドが `CountDownLatch` を待ったまま `main` が例外で終わると、`error.type` は `'Deadlock'`、`stderr` は `Exception in thread "main" java.lang.NullPointerException…` の 1 行
