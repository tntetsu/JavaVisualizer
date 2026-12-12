/**
 * queues.js — LinkedList・Stack・ArrayDeque・PriorityQueue（ADR-019）
 *
 * | Java | 表現 |
 * |---|---|
 * | LinkedList・Stack | リスト（JS の配列＋列挙されない印 __jlist）。List のメソッドは collections.js の callListMethod に任せる |
 * | ArrayDeque | リストと同じ印（__jlist: 'ArrayDeque'）＋列挙されない欄 __dq（本物の環状の配列 elements・head・tail） |
 * | PriorityQueue | リストと同じ印（__jlist: 'PriorityQueue'）＋列挙されない欄 __pq（比べ方）。配列そのものが本物の queue（ヒープ） |
 *
 * 見せる配列の並びは、いつも本物の繰り返しの順（println と同じ）：ArrayDeque・LinkedList は先頭から、Stack は下から、
 * PriorityQueue はヒープの配列の順。ArrayDeque は、変えるたびに環状の配列から並べ直す。
 *
 * 繰り返しの途中で変えたときの振る舞い（ConcurrentModificationException になるか）は、本物のイテレーターを再現する：
 * - LinkedList・Stack・PriorityQueue は変更の回数（列挙されない __jmod。本物の modCount）で見る
 * - ArrayDeque は変更の回数を持たない。はじめの要素の数だけ進み、環状の配列の空いた所に当たったら止まる（本物の DeqIterator）
 */
import { JavaError, isList, isSet, makeList } from './values.js';
import { callListMethod, cmpWith, naturalCompare } from './collections.js';
import { VOID } from './maps.js';
import { isJObject, isEnumConstant, isSubtypeName } from './objects.js';

/** ADR-019 で足した種類（ArrayList・List.of は collections.js） */
export const QUEUE_KINDS = new Set(['LinkedList', 'Stack', 'ArrayDeque', 'PriorityQueue']);
/** List でない種類（get(i) などは使えない。equals・hashCode は同一性） */
export const NON_LIST_KINDS = new Set(['ArrayDeque', 'PriorityQueue']);
export const isQueueKind = (v) => isList(v) && QUEUE_KINDS.has(v.__jlist);
/** List を実装している種類か（List.equals の相手になれるか） */
export const isListKind = (v) => isList(v) && !NON_LIST_KINDS.has(v.__jlist);

const nsee = () => new JavaError('NoSuchElementException', null);
const npe = () => new JavaError('NullPointerException', null);
const hidden = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, writable: true });
const bump = (q) => { q.__jmod = (q.__jmod ?? 0) + 1; };

// ── ArrayDeque（本物の環状の配列） ─────────────────────────────────────────────

const inc = (i, n) => (i + 1 >= n ? 0 : i + 1);
const dec = (i, n) => (i - 1 < 0 ? n - 1 : i - 1);
const sub = (i, j, n) => { const d = i - j; return d < 0 ? d + n : d; };

/** 環状の配列から、見せる配列（先頭から末尾）を作り直す */
function syncDeque(q) {
  const { es, head, tail } = q.__dq;
  const out = [];
  for (let i = head, k = sub(tail, head, es.length); k > 0; i = inc(i, es.length), k--) out.push(es[i]);
  q.length = 0;
  q.push(...out);
}

/** 本物の ArrayDeque.grow(needed) */
function growDeque(q, needed) {
  const d = q.__dq;
  const old = d.es.length;
  const jump = old < 64 ? old + 2 : old >> 1;
  const cap = needed > jump ? old + needed : old + jump;
  const es = d.es.concat(new Array(cap - old).fill(null));
  if (d.tail < d.head || (d.tail === d.head && es[d.head] != null)) {
    const space = cap - old;
    for (let i = old - 1; i >= d.head; i--) es[i + space] = es[i];
    for (let i = d.head; i < d.head + space; i++) es[i] = null;
    d.head += space;
  }
  d.es = es;
}

function dequeAddLast(q, e) {
  if (e === null) throw npe();
  const d = q.__dq;
  d.es[d.tail] = e;
  d.tail = inc(d.tail, d.es.length);
  if (d.head === d.tail) growDeque(q, 1);
}

function dequeAddFirst(q, e) {
  if (e === null) throw npe();
  const d = q.__dq;
  d.head = dec(d.head, d.es.length);
  d.es[d.head] = e;
  if (d.head === d.tail) growDeque(q, 1);
}

function dequePollFirst(q) {
  const d = q.__dq;
  const e = d.es[d.head];
  if (e != null) { d.es[d.head] = null; d.head = inc(d.head, d.es.length); }
  return e ?? null;
}

function dequePollLast(q) {
  const d = q.__dq;
  const t = dec(d.tail, d.es.length);
  const e = d.es[t];
  if (e != null) { d.es[t] = null; d.tail = t; }
  return e ?? null;
}

/** 本物の ArrayDeque.delete(i)：前と後ろの短い方を 1 つずらす。後ろを左へずらしたら true */
function dequeDelete(q, i) {
  const d = q.__dq;
  const n = d.es.length;
  const front = sub(i, d.head, n), back = sub(d.tail, i, n) - 1;
  if (front < back) {
    for (let k = i; k !== d.head; k = dec(k, n)) d.es[k] = d.es[dec(k, n)];
    d.es[d.head] = null;
    d.head = inc(d.head, n);
    return false;
  }
  d.tail = dec(d.tail, n);
  for (let k = i; k !== d.tail; k = inc(k, n)) d.es[k] = d.es[inc(k, n)];
  d.es[d.tail] = null;
  return true;
}

function newDeque(cap, elemType) {
  const q = makeList([], { kind: 'ArrayDeque', elemType });
  hidden(q, '__dq', { es: new Array(cap).fill(null), head: 0, tail: 0 });
  return q;
}

/** ArrayDeque のメソッド（Deque・Queue・Collection） */
function callDequeMethod(q, name, args, ctx) {
  const a0 = args[0];
  const d = q.__dq;
  const first = () => { const e = d.es[d.head]; if (e == null) throw nsee(); return e; };
  const last = () => { const e = d.es[dec(d.tail, d.es.length)]; if (e == null) throw nsee(); return e; };
  const indexOf = (o) => { for (let i = d.head; i !== d.tail; i = inc(i, d.es.length)) if (ctx.equals(o, d.es[i])) return i; return -1; };
  switch (name) {
    case 'add': case 'addLast': dequeAddLast(q, a0); return name === 'add' ? true : VOID;
    case 'offer': case 'offerLast': dequeAddLast(q, a0); return true;
    case 'push': case 'addFirst': dequeAddFirst(q, a0); return VOID;
    case 'offerFirst': dequeAddFirst(q, a0); return true;
    case 'poll': case 'pollFirst': return dequePollFirst(q);
    case 'pollLast': return dequePollLast(q);
    case 'pop': case 'remove': case 'removeFirst':
      if (name === 'remove' && args.length === 1) {
        if (a0 === null) return false;
        const i = indexOf(a0);
        if (i < 0) return false;
        dequeDelete(q, i);
        return true;
      }
      first();
      return dequePollFirst(q);
    case 'removeLast': last(); return dequePollLast(q);
    case 'element': case 'getFirst': return first();
    case 'getLast': return last();
    case 'peek': case 'peekFirst': return d.es[d.head] ?? null;
    case 'peekLast': return d.es[dec(d.tail, d.es.length)] ?? null;
    case 'contains': return a0 !== null && indexOf(a0) >= 0;
    case 'clear': d.es.fill(null); d.head = 0; d.tail = 0; return VOID;
    case 'addAll': {
      if (a0 === null) throw npe();
      const xs = [...a0];
      const s = q.length;
      const needed = s + xs.length + 1 - d.es.length;
      if (needed > 0) growDeque(q, needed);
      for (const x of xs) dequeAddLast(q, x);
      return xs.length > 0;
    }
  }
  return undefined;
}

// ── PriorityQueue（本物のヒープ） ──────────────────────────────────────────────

function pqCmp(q, a, b, ctx) { return cmpWith(q.__pq.cmp, a, b, ctx); }

/** 本物の siftUp（k の位置に x を入れ、親より小さい間は上げる） */
function siftUp(q, k, x, ctx) {
  while (k > 0) {
    const parent = (k - 1) >>> 1;
    const e = q[parent];
    if (pqCmp(q, x, e, ctx) >= 0) break;
    q[k] = e;
    k = parent;
  }
  q[k] = x;
}

/** 本物の siftDown（大きさ n のヒープの k の位置に x を入れ、子より大きい間は下げる） */
function siftDown(q, k, x, n, ctx) {
  const half = n >>> 1;
  while (k < half) {
    let child = 2 * k + 1;
    let c = q[child];
    const right = child + 1;
    if (right < n && pqCmp(q, c, q[right], ctx) > 0) c = q[child = right];
    if (pqCmp(q, x, c, ctx) <= 0) break;
    q[k] = c;
    k = child;
  }
  q[k] = x;
}

/**
 * 比べ方がないとき、1 つ目に入れる値が Comparable か（本物は 1 つ目でも Comparable にキャストする。compareTo は呼ばない）
 */
function requireComparable(q, x, ctx) {
  if (q.__pq.cmp !== null || q.length !== 0) return;
  if (isJObject(x)) {
    if (!isEnumConstant(x) && !isSubtypeName(x.cls, 'Comparable')) {
      throw new JavaError('ClassCastException', `class ${x.cls.binaryName} cannot be cast to class java.lang.Comparable`);
    }
    return;
  }
  naturalCompare(x, x, ctx);   // 文字列・数は通り、リストなどは ClassCastException（利用者のコードは呼ばない）
}

/**
 * ヒープを写しの上で変え、終わってから見せる配列に書き戻す。比べ方（ラムダ式・compareTo）を呼んでいる途中の、
 * 並べ替えの途中の中身を見せない（本物の変数の状態の比較でも、途中は JDK の中なので見えない）
 */
function onCopy(q, fn) {
  const w = [...q];
  hidden(w, '__pq', q.__pq);
  try {
    return fn(w);
  } finally {
    q.length = 0;   // 途中で例外になっても、そこまでの変更は残す（本物の addAll と同じ）
    q.push(...w);
  }
}

function offerTo(w, x, ctx) {
  if (x === null) throw npe();
  requireComparable(w, x, ctx);
  const i = w.length;
  w.push(x);
  siftUp(w, i, x, ctx);
}

function pqOffer(q, x, ctx) {
  onCopy(q, (w) => offerTo(w, x, ctx));
  bump(q);
}

function pqPoll(q, ctx) {
  if (q.length === 0) return null;
  bump(q);
  return onCopy(q, (w) => {
    const result = w[0];
    const x = w.pop();
    if (w.length > 0) siftDown(w, 0, x, w.length, ctx);
    return result;
  });
}

/** 本物の removeAt(i)：最後の要素を i に下げ（上げ）る。上がって i より前に来たら、その要素を返す */
function pqRemoveAt(q, i, ctx) {
  bump(q);
  return onCopy(q, (w) => {
    const s = w.length - 1;
    if (s === i) { w.pop(); return null; }
    const moved = w.pop();
    siftDown(w, i, moved, s, ctx);
    if (w[i] === moved) {
      siftUp(w, i, moved, ctx);
      if (w[i] !== moved) return moved;
    }
    return null;
  });
}

function newPQ(cmp, elemType) {
  const q = makeList([], { kind: 'PriorityQueue', elemType });
  hidden(q, '__pq', { cmp });
  return q;
}

/** PriorityQueue のメソッド（Queue・Collection） */
function callPQMethod(q, name, args, ctx) {
  const a0 = args[0];
  const indexOf = (o) => (o === null ? -1 : q.findIndex(x => ctx.equals(o, x)));
  switch (name) {
    case 'add': case 'offer': pqOffer(q, a0, ctx); return true;
    case 'poll': return pqPoll(q, ctx);
    case 'remove':
      if (args.length === 1) {
        const i = indexOf(a0);
        if (i < 0) return false;
        pqRemoveAt(q, i, ctx);
        return true;
      }
      if (q.length === 0) throw nsee();
      return pqPoll(q, ctx);
    case 'peek': return q.length ? q[0] : null;
    case 'element': if (!q.length) throw nsee(); return q[0];
    case 'contains': return indexOf(a0) >= 0;
    case 'clear': bump(q); q.length = 0; return VOID;
    case 'addAll': {
      if (a0 === null) throw npe();
      if (a0 === q) throw new JavaError('IllegalArgumentException', null);
      const xs = [...a0];
      onCopy(q, (w) => { for (const x of xs) { offerTo(w, x, ctx); bump(q); } });
      return xs.length > 0;
    }
  }
  return undefined;
}

// ── LinkedList・Stack ─────────────────────────────────────────────────────────

/** Stack（Vector）の中の配列の容量（10 から、足りなくなったら 2 倍。負の位置の例外の文面に使う） */
function vectorGrow(q) {
  while (q.length > q.__vcap) q.__vcap *= 2;
}

/** Stack（Vector）の位置の検査（本物は ArrayList と違う文面） */
function vectorIndex(q, i) {
  if (i >= q.length) throw new JavaError('ArrayIndexOutOfBoundsException', `Array index out of range: ${i}`);
  if (i < 0) throw new JavaError('ArrayIndexOutOfBoundsException', `Index ${i} out of bounds for length ${q.__vcap}`);
}

const INDEX_TYPES = new Set(['int', 'short', 'byte', 'char']);

function callLinkedOrStack(q, name, args, ctx, argTypes) {
  const a0 = args[0];
  const stack = q.__jlist === 'Stack';
  const empty = () => { if (q.length === 0) throw stack ? new JavaError('EmptyStackException', null) : nsee(); };
  if (stack) {
    switch (name) {
      case 'push': q.push(a0); return a0;
      case 'pop': empty(); return q.pop();
      case 'peek': empty(); return q[q.length - 1];
      case 'empty': return q.length === 0;
      case 'search': { for (let i = q.length - 1; i >= 0; i--) if (ctx.equals(a0, q[i])) return q.length - i; return -1; }
      case 'get': case 'set': vectorIndex(q, a0); break;
      case 'remove':
        if (args.length === 1 && (argTypes?.[0] ? INDEX_TYPES.has(argTypes[0]) : typeof a0 === 'number')) vectorIndex(q, a0);
        break;
    }
    return callListMethod(q, name, args, ctx, argTypes);
  }
  const checkIndex = (i) => { if (i < 0 || i >= q.length) throw new JavaError('IndexOutOfBoundsException', `Index: ${i}, Size: ${q.length}`); };
  switch (name) {
    case 'offer': case 'offerLast': q.push(a0); return true;
    case 'addLast': q.push(a0); return VOID;
    case 'push': case 'addFirst': q.unshift(a0); return VOID;
    case 'offerFirst': q.unshift(a0); return true;
    case 'poll': case 'pollFirst': return q.length ? q.shift() : null;
    case 'pollLast': return q.length ? q.pop() : null;
    case 'pop': case 'removeFirst': empty(); return q.shift();
    case 'removeLast': empty(); return q.pop();
    case 'element': case 'getFirst': empty(); return q[0];
    case 'getLast': empty(); return q[q.length - 1];
    case 'peek': case 'peekFirst': return q.length ? q[0] : null;
    case 'peekLast': return q.length ? q[q.length - 1] : null;
    case 'remove':
      if (args.length === 0) { empty(); return q.shift(); }
      if (argTypes?.[0] ? INDEX_TYPES.has(argTypes[0]) : typeof a0 === 'number') checkIndex(a0);
      break;
    case 'get': case 'set': checkIndex(a0); break;
  }
  return callListMethod(q, name, args, ctx, argTypes);
}

// ── 入口 ──────────────────────────────────────────────────────────────────────

/**
 * LinkedList・Stack・ArrayDeque・PriorityQueue のメソッド。見つからなければ undefined。
 * equals・hashCode・toString・forEach・removeIf などの共通のものは、ここか callListMethod が受け持つ
 */
export function callQueueMethod(q, name, args, ctx, argTypes = []) {
  const kind = q.__jlist;
  const n0 = q.length;
  let r;
  if (kind === 'ArrayDeque' || kind === 'PriorityQueue') {
    switch (name) {
      case 'size': return q.length;
      case 'isEmpty': return q.length === 0;
      case 'toString': return callListMethod(q, 'toString', [], ctx);
      // Object の equals・hashCode（中身で比べない。本物と同じ）
      case 'equals': return q === args[0];
      case 'hashCode': return ctx.hashCode(q);
      case 'forEach': {
        if (args[0] === null) throw npe();
        const mod0 = q.__jmod;
        for (const x of [...q]) ctx.call(args[0], [x], 'accept');
        if (kind === 'PriorityQueue' && q.__jmod !== mod0) throw new JavaError('ConcurrentModificationException', null);
        return VOID;
      }
      // Collection の型の変数から呼ぶもの（本物の AbstractCollection と同じく、contains・equals で調べる）
      case 'containsAll': {
        if (args[0] === null) throw npe();
        return [...args[0]].every(x => x !== null && q.some(y => ctx.equals(x, y)));
      }
      case 'removeAll': case 'retainAll': {
        if (args[0] === null) throw npe();
        const other = [...args[0]];
        const keep = [...q].filter(x => other.some(y => ctx.equals(x, y)) === (name === 'retainAll'));
        if (keep.length === q.length) return false;
        rebuild(q, keep, ctx);
        return true;
      }
      case 'removeIf': {
        if (args[0] === null) throw npe();
        const keep = [...q].filter(x => !ctx.call(args[0], [x], 'test'));
        if (keep.length === q.length) return false;
        rebuild(q, keep, ctx);
        return true;
      }
    }
    r = kind === 'ArrayDeque' ? callDequeMethod(q, name, args, ctx) : callPQMethod(q, name, args, ctx);
    if (kind === 'ArrayDeque' && r !== undefined) syncDeque(q);
    return r;
  }
  r = callLinkedOrStack(q, name, args, ctx, argTypes);
  if (q.length !== n0 || name === 'clear') bump(q);
  if (kind === 'Stack') vectorGrow(q);
  return r;
}

/** removeIf の残りで作り直す（ArrayDeque は先頭から詰め直す。PriorityQueue は本物の heapify） */
function rebuild(q, keep, ctx) {
  if (q.__jlist === 'ArrayDeque') {
    const d = q.__dq;
    d.es.fill(null);
    d.head = 0;
    d.tail = 0;
    keep.forEach((x, i) => { d.es[i] = x; });
    d.tail = keep.length;
    syncDeque(q);
    return;
  }
  bump(q);
  onCopy(q, (w) => { w.length = 0; w.push(...keep); heapify(w, ctx); });
}

/** 本物の PriorityQueue.heapify */
function heapify(q, ctx) {
  const n = q.length;
  for (let i = (n >>> 1) - 1; i >= 0; i--) siftDown(q, i, q[i], n, ctx);
}

/**
 * new LinkedList<>()・new Stack<>()・new ArrayDeque<>(…)・new PriorityQueue<>(…)
 * @param {string} kind
 * @param {Array} args 評価した引数（容量の int・比べ方・コレクション）
 * @param {string|null} elemType 要素の型（表示に使う）
 */
export function constructQueue(kind, args, elemType, ctx) {
  const [a0, a1] = args;
  const isColl = (v) => Array.isArray(v);
  switch (kind) {
    case 'LinkedList': case 'Stack': {
      if (args.length && a0 === null) throw npe();
      const q = makeList(args.length ? [...a0] : [], { kind, elemType });
      hidden(q, '__jmod', 0);
      if (kind === 'Stack') { hidden(q, '__vcap', 10); vectorGrow(q); }
      return q;
    }
    case 'ArrayDeque': {
      if (args.length === 0) return syncAnd(newDeque(17, elemType));
      if (typeof a0 === 'number') return syncAnd(newDeque(a0 < 1 ? 1 : a0 + 1, elemType));
      if (a0 === null) throw npe();
      const xs = [...a0];
      const q = newDeque(xs.length < 1 ? 1 : xs.length + 1, elemType);
      for (const x of xs) dequeAddLast(q, x);
      return syncAnd(q);
    }
    case 'PriorityQueue': {
      if (args.length === 0) return withMod(newPQ(null, elemType));
      if (typeof a0 === 'number') {
        if (a0 < 1) throw new JavaError('IllegalArgumentException', null);
        return withMod(newPQ(args.length > 1 ? a1 : null, elemType));
      }
      if (!isColl(a0)) return withMod(newPQ(a0, elemType));   // 比べ方
      // new PriorityQueue<>(コレクション)：PriorityQueue・TreeSet は比べ方と並びを引き継ぐ。ほかは heapify
      if (isList(a0) && a0.__jlist === 'PriorityQueue') {
        const q = withMod(newPQ(a0.__pq.cmp, elemType));
        q.push(...a0);
        return q;
      }
      if (isSet(a0) && a0.__jset === 'TreeSet') {
        const q = withMod(newPQ(a0.__jsetMap?.__t.cmp ?? null, elemType));
        q.push(...a0);
        return q;
      }
      const q = withMod(newPQ(null, elemType));
      const xs = [...a0];
      if (xs.some(x => x === null)) throw npe();
      q.push(...xs);
      if (xs.length === 1) requireComparable({ __pq: q.__pq, length: 0 }, xs[0], ctx);
      heapify(q, ctx);
      return q;
    }
  }
  throw new Error(`constructQueue: ${kind}`);
}

const syncAnd = (q) => { syncDeque(q); return q; };
const withMod = (q) => { hidden(q, '__jmod', 0); return q; };

// ── イテレーター（拡張 for・iterator()） ─────────────────────────────────────

const cme = () => new JavaError('ConcurrentModificationException', null);

/**
 * 本物のイテレーターの状態を作る（iterators.js の makeIterator から使う）。
 * 戻り値の hasNext・next・remove を、iterators.js が呼ぶ
 */
export function queueIterator(q, ctx) {
  const kind = q.__jlist;
  if (kind === 'ArrayDeque') {
    const d = q.__dq;
    let cursor = d.head, remaining = q.length, lastRet = -1;
    return {
      hasNext: () => remaining > 0,
      next: () => {
        if (remaining <= 0) throw nsee();
        const es = d.es;
        const e = es[cursor];
        if (e == null) throw cme();
        lastRet = cursor;
        cursor = inc(cursor, es.length);
        remaining--;
        return e;
      },
      remove: () => {
        if (lastRet < 0) throw new JavaError('IllegalStateException', null);
        if (dequeDelete(q, lastRet)) cursor = dec(cursor, d.es.length);
        lastRet = -1;
        syncDeque(q);
      },
    };
  }
  if (kind === 'PriorityQueue') {
    let cursor = 0, lastRet = -1, expected = q.__jmod, forget = null, lastRetElt = null;
    return {
      hasNext: () => cursor < q.length || (forget !== null && forget.length > 0),
      next: () => {
        if (expected !== q.__jmod) throw cme();
        if (cursor < q.length) { lastRet = cursor++; return q[lastRet]; }
        if (forget !== null) {
          lastRet = -1;
          lastRetElt = forget.length ? forget.shift() : null;
          if (lastRetElt !== null) return lastRetElt;
        }
        throw nsee();
      },
      remove: () => {
        if (expected !== q.__jmod) throw cme();
        if (lastRet !== -1) {
          const moved = pqRemoveAt(q, lastRet, ctx);
          lastRet = -1;
          if (moved === null) cursor--;
          else (forget ??= []).push(moved);
        } else if (lastRetElt !== null) {
          const i = q.findIndex(x => x === lastRetElt);
          if (i >= 0) pqRemoveAt(q, i, ctx);
          lastRetElt = null;
        } else throw new JavaError('IllegalStateException', null);
        expected = q.__jmod;
      },
    };
  }
  // LinkedList（ListItr：nextIndex < size）・Stack（Vector の Itr：cursor != elementCount）
  const stack = kind === 'Stack';
  let cursor = 0, lastRet = -1, expected = q.__jmod;
  const hasNext = () => (stack ? cursor !== q.length : cursor < q.length);
  return {
    hasNext,
    next: () => {
      if (expected !== q.__jmod) throw cme();
      if (stack ? cursor >= q.length : !hasNext()) throw nsee();
      lastRet = cursor++;
      return q[lastRet];
    },
    remove: () => {
      if (stack) {
        if (lastRet === -1) throw new JavaError('IllegalStateException', null);
        if (expected !== q.__jmod) throw cme();
      } else {
        if (expected !== q.__jmod) throw cme();
        if (lastRet === -1) throw new JavaError('IllegalStateException', null);
      }
      q.splice(lastRet, 1);
      bump(q);
      cursor = lastRet;
      lastRet = -1;
      expected = q.__jmod;
    },
  };
}
