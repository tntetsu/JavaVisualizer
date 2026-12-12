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

export class Threads {
  /**
   * @param {object} rt 実行時の状態（recorder・callSite を使う）
   * @param {{ uncaught: (thread: object, error: any) => boolean }} hooks
   *   uncaught：スレッド（main 以外）の中で捕まえられなかった例外を出力に書く。Java の例外でなければ false（そのまま投げる）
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
      try {
        out = th.t.run(onSignal);
      } catch (e) {
        if (th === main || !this.hooks.uncaught(th, e)) throw e;
        out = { done: true };
      }
      if (out.done) this.#finish(th);
      let next = this.queue.shift();
      while (!next && this.#advance()) next = this.queue.shift();
      if (!next) {
        if (this.list.every(x => x.state === 'done')) return;
        throw new DeadlockError(this.list.filter(x => x.state === 'waiting'));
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
}
