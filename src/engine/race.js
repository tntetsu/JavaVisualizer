/**
 * race.js — データ競合の候補（ADR-023 ★2 案 a。GoVisualizer の src/engine/race.js（ADR-009 の 3）を写したもの）
 *
 * 本物の ThreadSanitizer と同じ考え方で、「先に起きた」（happens-before）の関係をベクトル時計でたどる。
 * スレッドごとに時計（スレッドの番号 → 数）を持ち、同期で時計を渡す：
 * - start()：作った側の時計を、作られた側が受け継ぐ（fork）
 * - join()：終わったスレッドが置いた時計を受け取る
 * - synchronized の鍵：手放すときに置き（release）、取るときに受け取る（acquire）
 * - AtomicInteger の操作：置いて、受け取る
 *
 * static フィールドとオブジェクトのフィールドごとに、最後の書き込みと、スレッドごとの最後の読み込みを持つ。
 * 片方が書き込みで、時計で「先に起きた」と言えない別のスレッドの読み書きの組を、競合の候補として記録する。
 * 本物と同じく、1 つの場所について報告するのは最初の 1 組だけ。2 つ目のスレッドを作るまでは追わない
 */

/** @typedef {Map<number, number>} VC */

const join = (into, from) => {
  if (from) for (const [k, v] of from) if ((into.get(k) ?? 0) < v) into.set(k, v);
  return into;
};

export class RaceDetector {
  /** 2 つ目のスレッドができたら true */
  on = false;
  /** @type {WeakMap<object, VC>} スレッド → 時計 */
  #clocks = new WeakMap();
  /** @type {WeakMap<object, { s: VC, r: VC }>} 同期の相手（鍵・終わったスレッド・AtomicInteger）→ 置かれた時計 */
  #syncs = new WeakMap();
  /** @type {WeakMap<object, Map<any, object>>} 場所（束縛のスコープ・構造体・配列）→ 鍵 → 影 */
  #shadow = new WeakMap();

  /** @param {(race: object) => void} report 見つけた候補を渡す先（記録のイベント） */
  constructor(report) { this.report = report; }

  #vc(g) {
    let c = this.#clocks.get(g);
    if (!c) this.#clocks.set(g, c = new Map([[g.id, 1]]));
    return c;
  }

  /** start()：child は parent の時計を受け継ぐ */
  fork(parent, child) {
    this.on = true;
    const pc = this.#vc(parent);
    this.#clocks.set(child, new Map(pc).set(child.id, 1));
    pc.set(parent.id, pc.get(parent.id) + 1);
  }

  #sync(o) {
    let s = this.#syncs.get(o);
    if (!s) this.#syncs.set(o, s = { s: new Map(), r: new Map() });
    return s;
  }

  /** g の時計を o に置く（side は Go の名残。Java はいつも 's'） */
  release(g, o, side = 's') {
    if (!this.on || !o) return;
    const c = this.#vc(g);
    join(this.#sync(o)[side], c);
    c.set(g.id, c.get(g.id) + 1);
  }

  /** o に置かれた時計を g が受け取る */
  acquire(g, o, side = 's') {
    if (!this.on || !o) return;
    const s = this.#syncs.get(o);
    if (s) join(this.#vc(g), s[side]);
  }

  /**
   * 読み書き。holder と key で場所を決める（束縛ならスコープと名前、フィールドなら構造体とフィールド名、要素なら配列と添字）
   * @param {object} g 今のスレッド
   * @param {boolean} write
   * @param {{ line: number, column?: number }} loc
   * @param {string} name 画面に出す場所の名前
   */
  access(g, holder, key, write, loc, name) {
    if (!this.on || !holder || typeof holder !== 'object') return;
    let m = this.#shadow.get(holder);
    if (!m) this.#shadow.set(holder, m = new Map());
    let sh = m.get(key);
    if (!sh) m.set(key, sh = { w: null, r: new Map(), reported: false });
    const c = this.#vc(g);
    const now = { g: g.id, c: c.get(g.id), loc, write };
    const hb = (a) => a.g === g.id || a.c <= (c.get(a.g) ?? 0);
    if (!sh.reported) {
      let prev = sh.w && !hb(sh.w) ? sh.w : null;
      if (!prev && write) for (const a of sh.r.values()) if (!hb(a)) { prev = a; break; }
      if (prev) {
        sh.reported = true;
        this.report({
          name, write, line: loc?.line ?? 0, loc: loc ?? null, flow: g.id,
          prev: { write: prev.write, line: prev.loc?.line ?? 0, loc: prev.loc ?? null, flow: prev.g },
        });
      }
    }
    if (write) { sh.w = now; sh.r.clear(); } else sh.r.set(g.id, now);
  }
}
