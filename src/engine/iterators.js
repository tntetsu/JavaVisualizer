/**
 * iterators.js — コレクションの iterator()（hasNext・next・remove）
 *
 * | Java | 値 |
 * |---|---|
 * | Iterator（list.iterator()・set.iterator()・map.keySet().iterator() など） | { __type__: 'JIterator', kind: 'Iterator' } |
 *
 * 進み具合（どこまで返したか）は、列挙されない欄 __it に持つ。画面には中身を見せず、型の名前だけを書く
 * （本物の内部の欄は JDK のクラスごとに違う。ストリームと同じ扱い。ADR-011）。
 *
 * 本物との合わせ方：
 * - 集合・マップのビューは、拡張 for と同じく、はじめの中身を順にたどる。元のマップがイテレーターの外で変わったら、
 *   次の next()・remove() で ConcurrentModificationException（ADR-009）
 * - リストは今の中身をたどる（ArrayList の Itr と同じく、位置 cursor と最後に返した位置 lastRet）。リストは変更の回数を
 *   持たないので、外で長さが変わったことで ConcurrentModificationException にする
 * - remove()：next() の前・2 回続けては IllegalStateException、List.of・Set.of は UnsupportedOperationException
 * - LinkedList・Stack・ArrayDeque・PriorityQueue は queues.js の queueIterator（本物の各クラスのイテレーター。ADR-019）
 */
import { JavaError, isList, isSet } from './values.js';
import { sourceMap, mapRemove, VOID } from './maps.js';
import { callListMethod } from './collections.js';
import { isQueueKind, queueIterator } from './queues.js';

export const isIterator = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JIterator';

/** coll.iterator() */
export function makeIterator(coll, ctx) {
  const it = { __type__: 'JIterator', kind: 'Iterator' };
  // LinkedList・Stack・ArrayDeque・PriorityQueue は、本物のイテレーターの進み方を queues.js が再現する（ADR-019）
  if (isQueueKind(coll)) {
    Object.defineProperty(it, '__it', { value: { queue: queueIterator(coll, ctx) }, enumerable: false });
    return it;
  }
  const src = isList(coll) && !coll.__jview ? null : sourceMap(coll);
  const state = src
    ? { coll, src, entries: [...src.entries], items: [...coll], pos: 0, last: -1, mod0: src.__t.modCount }
    : { coll, src: null, pos: 0, last: -1, size0: coll.length };
  Object.defineProperty(it, '__it', { value: state, enumerable: false });
  return it;
}

const cme = () => new JavaError('ConcurrentModificationException', null);

/** 変えられない集合・リスト（Set.of・List.of。Collectors.toList() でないもの） */
const immutable = (c) => (isSet(c) ? c.__jsetMap && c.__jset === 'Set' : c.__jlist === 'List');

/** hasNext・next・remove（ほかの名前は静的な検査が先に止める。undefined を返す） */
export function callIteratorMethod(it, name, args, ctx) {
  const s = it.__it;
  if (s.queue) {
    switch (name) {
      case 'hasNext': return s.queue.hasNext();
      case 'next': return s.queue.next();
      case 'remove': s.queue.remove(); return VOID;
    }
    return undefined;
  }
  const changed = () => (s.src ? s.src.__t.modCount !== s.mod0 : s.coll.length !== s.size0);
  const size = () => (s.src ? s.items.length : s.coll.length);
  switch (name) {
    case 'hasNext': return s.pos < size();
    case 'next': {
      if (changed()) throw cme();
      if (s.pos >= size()) throw new JavaError('NoSuchElementException', null);
      s.last = s.pos++;
      return s.src ? s.items[s.last] : s.coll[s.last];
    }
    case 'remove': {
      if (immutable(s.coll)) throw new JavaError('UnsupportedOperationException', null);
      if (s.coll?.__jlist === 'Arrays.asList') throw new JavaError('UnsupportedOperationException', 'remove');   // 本物の Arrays$ArrayItr は Iterator の既定の remove（ADR-024）
      if (s.last < 0) throw new JavaError('IllegalStateException', null);
      if (changed()) throw cme();
      if (s.src) {
        // 元のマップから除き、集合の配列（自分の集合・keySet などのビュー）からも除く
        mapRemove(s.src, s.entries[s.last].key, ctx);
        const i = s.coll.indexOf(s.items[s.last]);
        if (i >= 0) s.coll.splice(i, 1);
        s.mod0 = s.src.__t.modCount;
      } else {
        callListMethod(s.coll, 'remove', [s.last], ctx, ['int']);
        s.pos = s.last;
        s.size0 = s.coll.length;
      }
      s.last = -1;
      return VOID;
    }
  }
}
