/**
 * generics.js — 自作の総称クラス・総称メソッドの型の道具（ADR-015）
 *
 * 型は文字列（'T'・'T[]'・'List<T>'・'Pair<K,V>'）。型パラメータの名前 → 型の表（{ T: 'Integer' }）で置き換える。
 * 静的な検査（check.js）は呼び出しごとに型引数を決め（推論）、評価器（interpreter.js）はその表を
 * フレームに置いて、変数の型を実際の型で見せる（GoVisualizer の ADR-007 の案 A と同じ見せ方）。
 * 実行の意味は本物と同じく型消去（実行時の値は型引数を持たない）。表は見せ方にだけ使う。
 */
import { baseType, typeArgs } from './values.js';

/** 型の文字列の中の型パラメータの名前を、表で置き換える（表にない名前はそのまま） */
export function substType(t, map) {
  if (typeof t !== 'string' || !map) return t;
  return t.replace(/\b[A-Za-z_]\w*\b/g, (w) => (Object.prototype.hasOwnProperty.call(map, w) ? map[w] : w));
}

/** 型パラメータの消去（境界の型の名前。境界がなければ Object） */
export const erasureOf = (tp) => (tp.bound ? baseType(tp.bound) : 'Object');

/** 型パラメータの並びの、消去の表（{ T: 'Object', E: 'Comparable' }） */
export function erasureMap(tparams) {
  const m = {};
  for (const tp of tparams ?? []) m[tp.name] = erasureOf(tp);
  return m;
}

/**
 * 総称クラスの型（Box<String>）から、クラスの型パラメータの表を作る。型引数がない（生の型 Box）ときは消去の型
 * @param {{ name: string, bound: string|null }[]} tparams クラスの型パラメータ
 * @param {string} t 型（Box<String>・Box）
 */
export function classTypeMap(tparams, t) {
  if (!tparams?.length) return null;
  const args = typeArgs(t);
  const m = {};
  tparams.forEach((tp, i) => { m[tp.name] = args.length === tparams.length && args[i] !== '' ? args[i] : erasureOf(tp); });
  return m;
}

/** 型パラメータの名前を並べた型（Box<T>・Pair<K,V>） */
export const selfType = (name, tparams) => (tparams?.length ? `${name}<${tparams.map(tp => tp.name).join(',')}>` : name);

/** 画面に見せる型引数の並び（<Integer>・<String, Integer>） */
export const showArgs = (args) => `<${args.join(', ')}>`;

/** 画面に見せる型（型引数の , のあとに空白。Pair<String, Integer>） */
export const showType = (t) => (typeof t === 'string' ? t.replace(/,(?! )/g, ', ') : t);

/**
 * 型 t（クラス cls の値の型。Holder<String>・IntBox）を、上のクラス・インターフェース name として見たときの型引数
 * （class IntBox implements Box<Integer> なら Box として ['Integer']。Holder<T> implements Box<T> の Holder<String> なら ['String']）。
 * 途中の総称のクラス・インターフェースの型引数も置き換えてたどる。型引数を書かずに継いだ（raw）なら []。name の下でなければ null（ADR-021・ADR-025）
 */
export function superTypeArgs(cls, name, t) {
  if (cls.name === name) return typeArgs(t);
  const map = cls.typeParams?.length ? classTypeMap(cls.typeParams, t) : null;
  const sub = (x) => (map ? substType(x, map) : x);
  const decls = [...(cls.node?.superClass ? [cls.node.superClass.name] : []), ...(cls.node?.interfaces ?? [])];
  const d = decls.find(x => baseType(x) === name);
  if (d) return typeArgs(sub(d));
  for (const k of [cls.superClass, ...(cls.interfaces ?? [])]) {
    if (!k || k.builtin) continue;
    const dk = decls.find(x => baseType(x) === k.name);
    const r = superTypeArgs(k, name, dk ? sub(dk) : k.name);
    if (r) return r;
  }
  return null;
}

/** 型 t（クラス cls の値）を、上のクラス target として見た型（IntBox → Box<Integer>）。型引数が分からなければ target の名前だけ（ADR-025） */
export function superView(cls, target, t) {
  if (!target.typeParams?.length) return target.name;
  const args = superTypeArgs(cls, target.name, t ?? cls.name);
  return args?.length === target.typeParams.length ? `${target.name}<${args.join(',')}>` : target.name;
}
