# ADR-023: スレッド（扱う範囲と見せ方の案）

- ステータス: 採用（2026-12-12、田中さんが ★1〜4 を案のとおりに決めた。★2 は案 a。段階 1 は同じ日に、追記の ★5〜★7 を案 a で決めて実装した。段階 2 は、この ADR の追記・利用者に見える例・テストを足す）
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

- **案 a（勧める）**：言語プロファイルで言葉を差し替えられるようにし（`flowNoun: 'スレッド'` のような欄）、Java は「スレッド」と出す。画面（作業ブランチ）に足すので、台帳 XR-053 に書き足してから作業ブランチに足し、タグを上げる。JS・Python・Go の画面は変わらない（test:dom と、PyVisualizer の画面の比べる道具で確かめる）
- 案 b：画面を変えず、Java でも「ゴルーチン」のまま出す（誤った言葉が出る）

### ★7 鍵を持っているスレッドの印（決定：案 a）

- **案 a（勧める）**：段階 1 では、状態のビューの待ちの説明（`BLOCKED：鍵（Counter@1）を待っている`。持っているスレッドの名前も添える）だけにし、オブジェクトのビューには印を付けない（画面を変えない）
- 案 b：メモリのビューで、鍵を持たれているオブジェクトに錠の印と持ち主の名前を付ける（画面を変えるので、下書きを付ける）

### 実装で決めたこと（2026-12-12）

- **扱うもの**：`new Thread(Runnable)`・`new Thread(Runnable, 名前)`・`new Thread(名前)`・`new Thread()`・`extends Thread`（`super(名前)`）、`start`・`join`・`join(ミリ秒)`・`run`・`getName`・`setName`・`isAlive`、`Thread.sleep`・`Thread.currentThread()`（`extends Thread` のクラスの中では修飾なしの `getName()`・`sleep(…)` も）、`Thread::start` などのメソッド参照、`synchronized` のメソッド（`static` はクラスの鍵）と文、`AtomicInteger`（`java.util.concurrent.atomic`。`get`・`set`・`incrementAndGet` など 12 個）、`InterruptedException`・`IllegalThreadStateException`（2 回目の `start()`）
- **名前**：名前を渡さずに作ったスレッドだけが、作った順に `Thread-0`・`Thread-1`…を使う（名前を渡したスレッドは番号を使わない。本物と同じ）。`Thread` の `toString()` は `Thread[#番号,名前,5,main]`（番号は本物では JVM の中のスレッドの数で変わるので、ここでは作った順）
- **スレッドの中の例外**：出力に `Exception in thread "Thread-0" java.lang.RuntimeException: boom` を、標準エラーとして書く（スタックの行は書かない。`main` の例外と同じ）
- **画面**：言語プロファイルに `flowLabel`（本物の名前）・`flowStacks: true`・`uiText`（★6 の差し替え。「データ競合の候補」「このスレッドだけに止まる」「start() し、まだ動いていない」の 3 つ）。画面が `uiText` を読むのは作業ブランチに足してから（台帳 XR-053）で、それまでは画面の言葉のまま（「ゴルーチン」「go 文」）
- **本物との比べ方**：出力の比較（`tests/oracle.test.js`）は、ほかのスレッドの例外の 1 行も比べ、名前に `_anyorder` のあるプログラムは行を並べ替えて比べる。変数の状態の変化（`tests/tools/TraceStates.java`）は、スレッドごとに行単位のステップをし、main 以外の変化に「スレッド名|」を付け、比べる側（`tests/line-state.test.js`）はスレッドごとの列を比べる。スレッドが書き換える物は static フィールドに置く（static フィールドは比べない）
- **サンプル**：`samples/36_threads.java`（2 つのスレッドが `sleep` で入れ替わり、`synchronized` と競合の候補の印を見せる）
