/**
 * threads.js — スレッドのスケジューラー（ADR-023 段階 1）
 *
 * 評価器はジェネレーター（ADR-013・016）なので、スレッドごとに駆動役（共通コアの Trampoline）を持ち、止まる所で合図（BLOCK）を
 * yield して切り替える（GoVisualizer の Scheduler と同じ形）。切り替える順（★1）：
 * - 動いているスレッドは、止まる所（join・Thread.sleep・取れない鍵・スレッドの終わり）まで動き続ける。start() では切り替えない
 * - 止まったら、動ける列（先入れ先出し）の先頭へ移る。列には、start() したスレッドと、待ちが解けたスレッドが、その順に並ぶ
 * - Thread.sleep は仮の時計（本当には待たない）。動けるスレッドがなくなったら、時計をいちばん早い目覚ましまで進める
 * - main が終わっても、ほかのスレッドが終わるまで動かす（本物と同じ）。誰も動けず目覚ましもなければデッドロック
 *
 * 記録（FlowRecorder）には、2 つ目のスレッドを start() したときに流れを足し（addFlow）、切り替えるたびに switchFlow で知らせる。
 * スレッドを使わないプログラムは、流れを足さないので、トレースは今までと同じ。
 *
 * 組み込みのメソッドが呼ぶラムダ式（forEach・ストリームなど）は入れ子の駆動役で動くので、その中では止まれない（★5 案 a）。
 * 止まる必要が出たら、まだ対応していない形のエラーにする（相手がもう終わっている join・空いている鍵なら、止まらないので動く）。
 *
 * 段階 2（ADR-023 追記）：wait／notify／notifyAll（鍵を手放して待つ。起こす順は待ち始めた順。★9 案 a）、ReentrantLock、CountDownLatch、
 * Future、スレッドのプール（ExecutorService。仕事の列は先入れ先出し、スレッドは上限まで仕事ごとに作る。本物の ThreadPoolExecutor と同じ）。
 * shutdown() を忘れて、プールのスレッドが仕事を待つだけになったら、エラーで止める（本物は終わらない。★8 案 a）。
 */
import { Trampoline, PAUSE } from 'js-interpreter/core';
import { JavaError, JavaCompileError } from './values.js';
import { RaceDetector } from './race.js';

/** 止まる合図（評価器が yield する。ジェネレーターでない物） */
export const BLOCK = Object.freeze({ threadBlock: true });
const onSignal = (v) => (v === BLOCK ? PAUSE : undefined);

/** 誰も動けない（デッドロック）。waiting は待っているスレッド */
export class DeadlockError extends Error {
  constructor(waiting) {
    super('deadlock');
    this.waiting = waiting;
  }
}

/** shutdown() を呼んでいないプールのスレッドだけが、仕事を待っている（本物は終わらない。★8 案 a）。pools はそのプール */
export class PoolNotShutdownError extends Error {
  constructor(pools) {
    super('pool not shut down');
    this.pools = pools;
  }
}

export class Threads {
  /**
   * @param {object} rt 実行時の状態（recorder・callSite を使う）
   * @param {{ uncaught: (thread: object, error: any) => boolean }} hooks
   *   uncaught：スレッドの中で（main は、ほかのスレッドが終わらずにデッドロックになったときだけ）捕まえられなかった例外を出力に書く。Java の例外でなければ false（そのまま投げる）
   */
  constructor(rt, hooks) {
    this.rt = rt;
    this.hooks = hooks;
    /** @type {object[]} 全部のスレッド（main を含む。start() した順） */
    this.list = [];
    this.queue = [];
    this.cur = null;
    this.main = null;
    this.now = 0;
    this.timers = [];
    this.seq = 0;
    /** Thread-0・Thread-1…の次の番号（名前を渡さずに作ったスレッドが使う） */
    this.nextNum = 0;
    /** 2 つ目のスレッドを start() したら true（記録に流れを足した） */
    this.flowsOn = false;
    /** 鍵：オブジェクト（static synchronized はクラス）→ { owner, count, waiters, name } */
    this.locks = new Map();
    /** データ競合の候補（★2 案 a。GoVisualizer の race.js を写したもの） */
    this.race = new RaceDetector((r) => rt.recorder.noteRace?.(r));
    /** プール（ExecutorService）の次の番号（pool-1・pool-2…。本物の Executors.defaultThreadFactory と同じく、作った順） */
    this.nextPool = 1;
    /** main の捕まえられなかった例外（ほかのスレッドが終わってから投げる） */
    this.mainError = null;
  }

  /** 新しいスレッドの情報（new Thread(…) で作る。まだ動かさない） */
  create(obj, { target = null, name = null, body }) {
    return { id: 0, name: name ?? `Thread-${this.nextNum++}`, kind: 'thread', state: 'new', wait: null, createdAt: null,
      obj, target, body, t: null, joiners: [], callSite: null, cancel: null };
  }

  /** main のスレッド（gen）から動かす。全部のスレッドが終わったら戻る */
  run(gen) {
    const main = this.main = { id: 1, name: 'main', kind: 'main', state: 'running', wait: null, createdAt: null,
      t: new Trampoline(gen), joiners: [], callSite: null, cancel: null };
    this.list.push(main);
    this.cur = main;
    for (;;) {
      const th = this.cur;
      let out;
      let abrupt = false;
      try {
        out = th.t.run(onSignal);
      } catch (e) {
        if (th === main) {
          // main の捕まえられなかった例外：本物と同じく、ほかのスレッドが終わるまで動かしてから、main の例外で終える
          // （ほかのスレッドが残っていなければ、すぐ投げる。Java の例外でなければ、そのまま投げる）
          if (!this.hooks.catchable(e) || this.list.every(x => x === main || x.state === 'done')) throw e;
          this.mainError = e;
        } else if (!this.hooks.uncaught(th, e)) throw e;
        out = { done: true };
        abrupt = true;
      }
      if (out.done) {
        this.#finish(th);
        if (th.pool) this.#workerExit(th, abrupt);
      }
      let next = this.queue.shift();
      while (!next && this.#advance()) next = this.queue.shift();
      if (!next) {
        if (this.list.every(x => x.state === 'done')) {
          if (this.mainError) throw this.mainError;
          return;
        }
        // 本物は終わらない。main の例外の 1 行は、本物と同じく標準エラーに書いておく
        if (this.mainError) this.hooks.uncaught(main, this.mainError);
        const waiting = this.list.filter(x => x.state === 'waiting');
        // 待っているのが、shutdown() していないプールの、仕事のないスレッドだけ（★8 案 a）
        if (waiting.every(x => x.idleIn)) throw new PoolNotShutdownError([...new Set(waiting.map(x => x.idleIn))]);
        throw new DeadlockError(waiting);
      }
      this.#switchTo(next, th);
    }
  }

  #switchTo(next, prev) {
    if (next === prev) {   // Thread.sleep(0) などで、止まったスレッドがすぐ動ける列の先頭に戻った
      next.state = 'running';
      next.wait = next.why = next.cancel = null;
      if (this.flowsOn) this.rt.recorder.updateFlow();
      return;
    }
    prev.callSite = this.rt.callSite;
    this.rt.callSite = next.callSite;
    next.state = 'running';
    next.wait = null;
    next.why = null;
    next.cancel = null;
    this.cur = next;
    if (this.flowsOn) this.rt.recorder.switchFlow(next, prev);
  }

  #finish(th) {
    th.state = 'done';
    th.wait = null;
    this.race.release(th, th);   // join で受け取る時計
    for (const j of th.joiners) this.#wake(j);
    th.joiners = [];
    if (this.flowsOn) this.rt.recorder.updateFlow();
  }

  /** 待っているスレッドを、動ける列の後ろに入れる */
  #wake(th) {
    if (th.state !== 'waiting') return;
    th.cancel?.();
    th.cancel = null;
    th.state = 'runnable';
    th.wait = null;
    th.why = null;
    this.queue.push(th);
    if (this.flowsOn) this.rt.recorder.updateFlow();
  }

  /** 時計をいちばん早い目覚ましまで進めて、その時刻のスレッドを、眠った順に起こす。目覚ましがなければ false */
  #advance() {
    if (!this.timers.length) return false;
    this.timers.sort((a, b) => a.when - b.when || a.seq - b.seq);
    const when = this.timers[0].when;
    if (when > this.now) this.now = when;
    while (this.timers.length && this.timers[0].when <= this.now) this.#wake(this.timers.shift().th);
    return true;
  }

  /** thread.start()：動ける列の後ろに入れる（切り替えない）。2 つ目のスレッドから記録に流れを足す */
  start(th, loc) {
    if (th.state !== 'new') throw new JavaError('IllegalThreadStateException', null, loc);
    const rec = this.rt.recorder;
    if (!this.flowsOn) {
      this.flowsOn = true;
      rec.addFlow(this.main);
      rec.switchFlow(this.main, null);
    }
    th.id = this.list.length + 1;
    th.createdAt = loc;
    th.state = 'runnable';
    th.t = new Trampoline(th.body(th));
    this.list.push(th);
    this.race.fork(this.cur, th);
    rec.addFlow(th);
    this.queue.push(th);
  }

  /** 今のスレッドを止める（wait は待ちの説明、cancel は待ちをやめるときの片付け）。入れ子の駆動役の中なら、まだ対応していない形のエラー */
  *#block(wait, why, loc, cancel) {
    const me = this.cur;
    me.state = 'waiting';
    me.wait = wait;
    me.why = why;
    me.cancel = cancel;
    if (this.flowsOn) this.rt.recorder.updateFlow();
    try {
      yield BLOCK;
    } catch (e) {
      // 入れ子の駆動役（組み込みのメソッドが呼ぶラムダ式）は止まれない（★5 案 a）
      if (e instanceof Error && e.message.startsWith('評価器の誤り：ジェネレーターでない物を yield した')) {
        cancel?.();
        me.state = 'running';
        me.wait = null;
        me.why = null;
        me.cancel = null;
        if (this.flowsOn) this.rt.recorder.updateFlow();
        throw new JavaCompileError('組み込みのメソッド（forEach・ストリームなど）が呼ぶラムダ式の中では、まだスレッドを止められません（for 文で書き直します）', loc,
          'blocking a thread inside a lambda called by a library method is not supported yet');
      }
      throw e;
    }
  }

  /** thread.join()・join(ミリ秒)：相手が終わるまで（ミリ秒を渡したら、長くてもその時間まで）待つ */
  *join(th, ms, loc) {
    if (ms !== null && ms < 0) throw new JavaError('IllegalArgumentException', 'timeout value is negative', loc);
    if (th.state !== 'new' && th.state !== 'done') {
      const me = this.cur;
      th.joiners.push(me);
      const timer = ms !== null && ms > 0 ? this.#addTimer(me, ms) : null;
      yield* this.#block(`WAITING (join ${th.name})`, { ja: `${th.name} の終わり`, en: `the end of ${th.name}` }, loc, () => {
        th.joiners = th.joiners.filter(x => x !== me);
        if (timer) this.timers = this.timers.filter(x => x !== timer);
      });
    }
    this.race.acquire(this.cur, th);
  }

  #addTimer(th, ms) {
    const timer = { when: this.now + ms, seq: this.seq++, th };
    this.timers.push(timer);
    return timer;
  }

  /** Thread.sleep(ミリ秒)：仮の時計で眠る（ほかのスレッドが動ける） */
  *sleep(ms, loc) {
    if (ms < 0) throw new JavaError('IllegalArgumentException', 'timeout value is negative', loc);
    const timer = this.#addTimer(this.cur, ms);
    yield* this.#block(`TIMED_WAITING (sleep ${ms} ms)`, null, loc, () => { this.timers = this.timers.filter(x => x !== timer); });
  }

  /** 鍵を取る（synchronized）。同じスレッドは入り直せる。ほかのスレッドが持っていれば、手放されるまで待つ */
  *lock(key, name, loc) {
    const me = this.cur;
    let l = this.locks.get(key);
    if (!l) this.locks.set(key, l = { owner: null, count: 0, waiters: [], name });
    if (l.owner === null || l.owner === me) {
      l.owner = me;
      l.count += 1;
    } else {
      l.waiters.push(me);
      // 手放したスレッドが、待っている列の先頭に鍵を渡す（release）ので、起きたときには持っている
      yield* this.#block(`BLOCKED (lock ${name} held by ${l.owner.name})`, { ja: `${name} の鍵`, en: `the lock of ${name}` }, loc, () => { l.waiters = l.waiters.filter(x => x !== me); });
    }
    this.race.acquire(me, l);
  }

  /** 鍵を手放す。数が 0 になったら、待っている列の先頭に渡す */
  unlock(key) {
    const l = this.locks.get(key);
    if (!l || l.owner !== this.cur) return;
    l.count -= 1;
    if (l.count > 0) return;
    this.race.release(this.cur, l);
    const next = l.waiters.shift();
    l.owner = next ?? null;
    if (next) {
      l.count = 1;
      this.#wake(next);
    }
  }

  /** AtomicInteger の操作：同期として扱う（置いて、受け取る） */
  atomic(o) {
    this.race.acquire(this.cur, o);
    this.race.release(this.cur, o);
  }

  /** 読み書き（データ競合の候補。static フィールドとオブジェクトのフィールド） */
  access(holder, key, write, loc, name) {
    if (this.race.on) this.race.access(this.cur, holder, key, write, loc, name);
  }

  // ── 段階 2（ADR-023 追記）：wait／notify、ReentrantLock、CountDownLatch、Future、プール ─────────────────

  /** obj.wait()・wait(ミリ秒)：鍵を手放して、notify されるまで（ミリ秒を渡したら、長くてもその時間まで）待ち、鍵を取り直す */
  *wait(key, name, ms, loc) {
    const me = this.cur;
    const l = this.locks.get(key);
    if (!l || l.owner !== me) throw new JavaError('IllegalMonitorStateException', 'current thread is not owner', loc);
    if (ms !== null && ms < 0) throw new JavaError('IllegalArgumentException', 'timeout value is negative', loc);
    const saved = l.count;
    l.count = 1;
    this.unlock(key);
    (l.waitSet ??= []).push(me);
    const timer = ms !== null && ms > 0 ? this.#addTimer(me, ms) : null;
    yield* this.#block(`WAITING (wait on ${name})`, { ja: `${name} の notify`, en: `notify on ${name}` }, loc, () => {
      l.waitSet = l.waitSet.filter(x => x !== me);
      l.waiters = l.waiters.filter(x => x !== me);
      if (timer) this.timers = this.timers.filter(x => x !== timer);
    });
    // notify されたら、鍵を手放したスレッドから渡されている。時間切れなら、鍵を取り直す
    if (l.owner !== me) yield* this.#acquire(l, me, `BLOCKED (lock ${name} held by`, { ja: `${name} の鍵`, en: `the lock of ${name}` }, loc);
    l.count = saved;
    this.race.acquire(me, l);
  }

  /** obj.notify()・notifyAll()：待っているスレッドを（待ち始めた順に、1 つかすべて）、鍵を待つ列へ移す */
  notify(key, name, all, loc) {
    const l = this.locks.get(key);
    if (!l || l.owner !== this.cur) throw new JavaError('IllegalMonitorStateException', 'current thread is not owner', loc);
    const moved = all ? (l.waitSet ?? []).splice(0) : (l.waitSet ?? []).splice(0, 1);
    for (const th of moved) {
      l.waiters.push(th);
      th.wait = `BLOCKED (lock ${name} held by ${l.owner.name})`;
      th.why = { ja: `${name} の鍵`, en: `the lock of ${name}` };
    }
    if (moved.length && this.flowsOn) this.rt.recorder.updateFlow();
  }

  /** 鍵 l を取れるまで待つ（wait から戻るとき） */
  *#acquire(l, me, waitPrefix, why, loc) {
    if (l.owner === null) {
      l.owner = me;
      l.count = 1;
      return;
    }
    l.waiters.push(me);
    yield* this.#block(`${waitPrefix} ${l.owner.name})`, why, loc, () => { l.waiters = l.waiters.filter(x => x !== me); });
  }

  /** ReentrantLock の lock()：synchronized の鍵と同じ（入り直せる）。待ちは本物の getState() と同じく WAITING */
  *rlock(key, name, loc) {
    const me = this.cur;
    let l = this.locks.get(key);
    if (!l) this.locks.set(key, l = { owner: null, count: 0, waiters: [], name });
    if (l.owner === null || l.owner === me) {
      l.owner = me;
      l.count += 1;
    } else {
      l.waiters.push(me);
      yield* this.#block(`WAITING (lock ${name} held by ${l.owner.name})`, { ja: `${name} の鍵`, en: `the lock of ${name}` }, loc, () => { l.waiters = l.waiters.filter(x => x !== me); });
    }
    this.race.acquire(me, l);
  }

  /** ReentrantLock の tryLock()：取れれば true（待たない） */
  tryLock(key, name) {
    const me = this.cur;
    let l = this.locks.get(key);
    if (!l) this.locks.set(key, l = { owner: null, count: 0, waiters: [], name });
    if (l.owner !== null && l.owner !== me) return false;
    l.owner = me;
    l.count += 1;
    this.race.acquire(me, l);
    return true;
  }

  /** ReentrantLock の unlock()：持っていなければ IllegalMonitorStateException（メッセージなし。本物と同じ） */
  runlock(key, loc) {
    const l = this.locks.get(key);
    if (!l || l.owner !== this.cur) throw new JavaError('IllegalMonitorStateException', null, loc);
    this.unlock(key);
  }

  /** 鍵を持っているスレッド（なければ null） */
  lockOwner(key) {
    return this.locks.get(key)?.owner ?? null;
  }

  /** CountDownLatch の情報（new CountDownLatch(数)） */
  newLatch(count) {
    return { count, waiters: [] };
  }

  /** latch.countDown()：数を 1 減らし、0 になったら待っているスレッドをみな（待ち始めた順に）動ける列に入れる */
  countDown(latch) {
    this.race.release(this.cur, latch);
    if (latch.count === 0) return;
    latch.count -= 1;
    if (latch.count === 0) {
      for (const th of latch.waiters.splice(0)) this.#wake(th);
    } else {
      for (const th of latch.waiters) th.wait = `WAITING (latch, count = ${latch.count})`;
      if (latch.waiters.length && this.flowsOn) this.rt.recorder.updateFlow();
    }
  }

  /** latch.await()・await(時間)：数が 0 になるまで待つ。時間を渡したら、0 になったかを返す */
  *await(latch, ms, loc) {
    const me = this.cur;
    if (latch.count > 0 && !(ms !== null && ms <= 0)) {
      latch.waiters.push(me);
      const timer = ms !== null ? this.#addTimer(me, ms) : null;
      yield* this.#block(`WAITING (latch, count = ${latch.count})`, { ja: 'CountDownLatch が 0 になること', en: 'a CountDownLatch to reach zero' }, loc, () => {
        latch.waiters = latch.waiters.filter(x => x !== me);
        if (timer) this.timers = this.timers.filter(x => x !== timer);
      });
    }
    if (latch.count === 0) this.race.acquire(me, latch);
    return latch.count === 0;
  }

  /** プール（Executors.newFixedThreadPool(上限)・newSingleThreadExecutor()）の情報 */
  newPool(max) {
    return { num: this.nextPool++, max, workers: [], tasks: [], idle: [], shutdown: false, terminated: false,
      completed: 0, nextThread: 1, termWaiters: [], allWorkers: [] };
  }

  /**
   * 仕事を渡す（submit・execute）。job = { run: () => ジェネレーター, future（execute は null） }。
   * スレッドの数が上限より少なければ、新しいスレッドを作ってその仕事を最初に渡す（空いているスレッドがあっても作る。本物と同じ）。
   * 上限なら仕事の列の後ろに入れ、仕事を待っているスレッドがあれば、待ち始めた順に 1 つ起こす
   */
  submit(pool, job, loc) {
    if (pool.shutdown) return false;
    this.race.release(this.cur, job);
    if (pool.workers.length < pool.max) {
      this.#addWorker(pool, job, loc);
    } else {
      pool.tasks.push(job);
      const w = pool.idle.shift();
      if (w) this.#wake(w);
    }
    return true;
  }

  #addWorker(pool, first, loc) {
    const th = this.create(null, { name: `pool-${pool.num}-thread-${pool.nextThread++}`, body: (t) => this.#workerLoop(pool, t, first) });
    th.pool = pool;
    pool.workers.push(th);
    pool.allWorkers.push(th);
    this.start(th, loc);
    this.hooks.poolChanged?.(pool);
    return th;
  }

  /** プールのスレッドの本体：仕事を受け取って動かし、列が空なら待つ。shutdown の後で列が空になったら終わる */
  *#workerLoop(pool, th, first) {
    let job = first;
    for (;;) {
      if (!job) {
        if (pool.tasks.length) {
          job = pool.tasks.shift();
          this.hooks.poolChanged?.(pool);
        }
        else if (pool.shutdown) return;
        else {
          pool.idle.push(th);
          th.idleIn = pool;
          yield* this.#block(`WAITING (task queue of pool-${pool.num})`, { ja: `pool-${pool.num} の仕事`, en: `a task of pool-${pool.num}` }, null,
            () => { pool.idle = pool.idle.filter(x => x !== th); });
          th.idleIn = null;
          continue;
        }
      }
      this.race.acquire(th, job);
      th.job = job;
      const f = job.future;
      if (f) {
        f.runner = th;
        f.state = 'running';
        for (const w of f.waiters) w.wait = `WAITING (Future of ${th.name})`;
      }
      try {
        const v = yield job.run();
        if (f) this.#settle(f, 'done', v, null);
      } catch (e) {
        if (!f || !this.hooks.catchable(e)) throw e;
        this.#settle(f, 'failed', null, e);
      } finally {
        th.job = null;
        pool.completed += 1;
        this.hooks.poolChanged?.(pool);
      }
      job = null;
    }
  }

  /** Future を決める（終わり・例外）。待っているスレッドを、待ち始めた順に起こす */
  #settle(f, state, value, exc) {
    f.state = state;
    f.value = value;
    f.exc = exc;
    this.race.release(this.cur, f);
    this.hooks.settled?.(f);
    for (const th of f.waiters.splice(0)) this.#wake(th);
  }

  /** プールのスレッドが終わった。例外で終わったら、本物と同じく代わりのスレッドを作る。みな終わって shutdown 済みなら、プールの終わり */
  #workerExit(th, abrupt) {
    const pool = th.pool;
    pool.workers = pool.workers.filter(x => x !== th);
    if (abrupt && !pool.terminated) this.#addWorker(pool, null, th.createdAt);
    this.hooks.poolChanged?.(pool);
    this.#checkTerminated(pool);
  }

  #checkTerminated(pool) {
    if (pool.shutdown && !pool.terminated && pool.workers.length === 0) {
      pool.terminated = true;
      this.hooks.poolChanged?.(pool);
      for (const th of pool.termWaiters.splice(0)) this.#wake(th);
      if (this.flowsOn) this.rt.recorder.updateFlow();
    }
  }

  /** executor.shutdown()：新しい仕事を受け付けず、仕事を待っているスレッドを起こして終わらせる */
  shutdown(pool) {
    if (pool.shutdown) return;
    pool.shutdown = true;
    for (const w of pool.idle.splice(0)) this.#wake(w);
    this.#checkTerminated(pool);
  }

  /** executor.awaitTermination(時間)・close()（ms は null）：プールのスレッドがみな終わるまで待つ。終わったかを返す */
  *awaitTermination(pool, ms, loc) {
    const me = this.cur;
    if (!pool.terminated && !(ms !== null && ms <= 0)) {
      pool.termWaiters.push(me);
      const timer = ms !== null ? this.#addTimer(me, ms) : null;
      yield* this.#block(`WAITING (termination of pool-${pool.num})`, { ja: `pool-${pool.num} の終わり`, en: `the termination of pool-${pool.num}` }, loc, () => {
        pool.termWaiters = pool.termWaiters.filter(x => x !== me);
        if (timer) this.timers = this.timers.filter(x => x !== timer);
      });
    }
    if (pool.terminated) for (const w of pool.allWorkers) this.race.acquire(me, w);
    return pool.terminated;
  }

  /** Future の情報（submit が作る） */
  newFuture() {
    return { state: 'new', value: null, exc: null, waiters: [], runner: null };
  }

  /** future.get()・get(時間)：終わるまで待つ。時間切れなら timedOut: true */
  *futureGet(f, ms, loc) {
    const me = this.cur;
    if (f.state !== 'done' && f.state !== 'failed' && !(ms !== null && ms <= 0)) {
      f.waiters.push(me);
      const timer = ms !== null ? this.#addTimer(me, ms) : null;
      const who = f.runner ? `Future of ${f.runner.name}` : 'Future';
      yield* this.#block(`WAITING (${who})`, { ja: 'Future の結果', en: 'the result of a Future' }, loc, () => {
        f.waiters = f.waiters.filter(x => x !== me);
        if (timer) this.timers = this.timers.filter(x => x !== timer);
      });
    }
    if (f.state !== 'done' && f.state !== 'failed') return { timedOut: true };
    this.race.acquire(me, f);
    return { timedOut: false };
  }

  /** ConcurrentHashMap などの操作：同期として扱う（置いて、受け取る） */
  synced(o) {
    this.atomic(o);
  }
}
