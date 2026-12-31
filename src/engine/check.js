/**
 * check.js — 静的な検査（コンパイルエラー。Phase 0 スパイク、ADR-004）
 *
 * 実行の前に、すべてのメソッドの本体を型を推論しながらたどり、入門でよく出るコンパイルエラーを見つける：
 * - 宣言していない変数・メソッド・クラス（cannot find symbol）
 * - 型の合わない代入・初期化・return・引数（incompatible types：int x = 3.5; String s = 1; int n = "1";）
 * - 条件が boolean でない（if (x = 1)）
 * - return の忘れ（missing return statement）
 * - static の文脈からインスタンスのメンバーを使う
 *
 * 型が分からない式（まだ表を作っていない組み込みのメソッドなど）は null とし、検査を見送る（誤ってエラーにしない）。
 * 見送るもの（ADR-004）：オーバーロードの細かな解決、到達できない文、変数の確実な初期化（実行時に検出）。
 * 自作の総称クラス・総称メソッド（ADR-015）：型パラメータは今の型の表 tvars で型として扱い、呼び出しごとに型引数を決めて（推論）
 * 呼び出しの式に印（typeArgMap）を付ける。評価器はその印で、変数の型を実際の型で見せる。
 */
import { JavaCompileError, isPrimitiveType, isArrayType, elemTypeOf, BOXES, unboxType as unboxBox, boxType, baseType, typeArgs } from './values.js';
import { BUILTIN_CLASSES, findMethods, instanceFields, findStaticField, hasInstanceField, outerClassOf, isSubtypeName, lookupOrder } from './objects.js';
import { BIGINTEGER_METHODS } from './bigint.js';
import { TIME, TIME_SUPER, TIME_COMPARABLE } from './time.js';
import { hasMethod, hasField, missingMethod, missingClass, typeArity } from './known-names.js';
import { substType, classTypeMap, erasureMap, erasureOf, selfType, superTypeArgs, superView } from './generics.js';

const err = (ja, loc, javac) => new JavaCompileError(anonText(capText(ja, true), true), loc, anonText(capText(javac, false), false));
/** 見つからないメソッド・フィールド・クラス：Java にはあって、まだ対応していないものは、そう言い切る（ADR-034） */
const noMethod = (owner, name, loc, label) => { const [ja, en] = missingMethod(owner, name, label); return err(ja, loc, en); };

/** 匿名クラスの名前（Main$1）→ new の後ろに書いた型（ADR-028）。誤りの文面では、javac と同じく <anonymous Runnable> と書く */
let anonTypes = new Map();
const anonText = (s, ja) => (s && anonTypes.size ? s.replace(/(?<!anonymous |[\w$])[A-Za-z_][\w$]*\$\d+(?![\w$])/g, (w) => (!anonTypes.has(w) ? w : ja ? `匿名クラス（${anonTypes.get(w)}）` : `<anonymous ${anonTypes.get(w)}>`)) : s);

// ── ワイルドカードとキャプチャ（ADR-026） ─────────────────────────────────────
// 本物と同じく、ワイルドカードの型（List<? extends Number>）の式は、読んだ所で ? を名前のない型 CAP#n（上限・下限つき）に置き換える。
// 型の文字列には通し番号の CAP#n を使い、誤りの文面を作るときに、文面の中で出てきた順に CAP#1・CAP#2 と振り直す（javac と同じ）

/** ワイルドカードの型引数なら { kind: 'extends'|'super'|null, bound } */
const wildOf = (a) => {
  const m = typeof a === 'string' && a.match(/^\?(?: (extends|super) (.+))?$/);
  return m ? { kind: m[1] ?? null, bound: m[2] ?? null } : null;
};
/** CAP#n → { upper, lower, wild }（検査のたびに作り直す） */
let captures = new Map();
let capCount = 0;
const isCap = (t) => typeof t === 'string' && captures.has(t);
/** 誤りの文面の CAP#n を、出てきた順に振り直す。日本語の説明では、もとのワイルドカードも書き添える */
function capText(text, ja) {
  if (typeof text !== 'string' || !text.includes('CAP#')) return text;
  const order = new Map();
  return text.replace(/CAP#\d+/g, (c) => {
    if (!order.has(c)) order.set(c, order.size + 1);
    const w = captures.get(c)?.wild;
    return `CAP#${order.get(c)}${ja && w ? `（${w}）` : ''}`;
  });
}
/** 型 t の一番外の型引数のワイルドカードを、新しい CAP#n に置き換える（キャプチャ）。境界は、自作の総称クラスなら型パラメータの境界も使う */
function captureType(t, classes) {
  if (typeof t !== 'string' || !t.includes('?') || /^(class|builtin):/.test(t) || t.endsWith(']')) return t;
  const ta = typeArgs(t);
  if (!ta.some(wildOf)) return t;
  const tps = classes?.get(baseType(t))?.typeParams ?? [];
  return `${baseType(t)}<${ta.map((a, i) => {
    const w = wildOf(a);
    if (!w) return a;
    const name = `CAP#${++capCount}`;
    const declared = tps[i]?.bound ?? null;
    captures.set(name, { upper: (w.kind === 'extends' && w.bound !== 'Object' ? w.bound : declared) ?? 'Object', lower: w.kind === 'super' ? w.bound : null, wild: a });
    return name;
  }).join(',')}>`;
}
/**
 * 上限がラッパー型の型パラメータ・キャプチャの値（T extends Integer・V<? extends Integer> の get()）は、そのラッパー型として計算できる（JLS 5.1.8）。
 * 上限がラッパー型でなければ、そのまま（? extends String の値の + は、javac も誤りにする）
 */
function boxView(t) {
  let v = t;
  for (let k = 0; k < 20 && typeof v === 'string' && (isCap(v) || tvars.has(v)); k++) v = isCap(v) ? captures.get(v).upper : tvars.get(v);
  return BOXES[v] ? v : t;
}
/** ラッパー型（と、上限がラッパー型の型パラメータ・キャプチャ）から取り出した基本型 */
const unboxType = (t) => unboxBox(boxView(t));
/** キャプチャを戻す（var の型・評価器への印に使う）：一番外の CAP#n は上限、型引数の中の CAP#n はもとのワイルドカード */
function uncapture(t, top = true) {
  if (typeof t !== 'string' || !t.includes('CAP#')) return t;
  if (isCap(t)) return top ? uncapture(captures.get(t).upper, true) : captures.get(t).wild;
  const ta = typeArgs(t);
  return ta.length ? `${baseType(t)}<${ta.map(a => uncapture(a, false)).join(',')}>` : t;
}
/** ワイルドカードの型引数を外した型（List<? super Integer> → List<Integer>。new の <> の推論・ラムダ式の入れる先に使う。JLS 9.9） */
function dewild(t) {
  if (typeof t !== 'string' || !t.includes('?')) return t;
  const ta = typeArgs(t);
  if (!ta.length) return t;
  return `${baseType(t)}<${ta.map(a => { const w = wildOf(a); return w ? (w.bound ?? 'Object') : a; }).join(',')}>`;
}
/** 型引数 f が、型引数 t（ワイルドカードかもしれない）に含まれるか（List<Integer> は List<? extends Number> に入る。JLS 4.5.1） */
function argContained(f, t, classes) {
  if (f === t) return true;
  const w = wildOf(t);
  if (!w) return false;
  if (!w.kind) return true;
  const fw = wildOf(f);
  if (w.kind === 'extends') {
    if (fw) return fw.kind === 'extends' ? assignable(fw.bound, w.bound, classes) : w.bound === 'Object';
    return assignable(f, w.bound, classes);
  }
  if (fw) return fw.kind === 'super' && assignable(w.bound, fw.bound, classes);
  return assignable(w.bound, f, classes);
}
const argsContained = (fa, ta, classes) => fa.length === ta.length && fa.every((f, i) => argContained(f, ta[i], classes));

/** いま調べているメソッドで使える型パラメータ：名前 → 境界の型（なければ null）。ADR-015 */
let tvars = new Map();
/** いま調べているクラスの型パラメータの名前（static の文脈で使うとエラー） */
let classTvarNames = new Set();

// ── 型の関係 ──────────────────────────────────────────────────────────────────

const NUMERIC_RANK = { byte: 1, short: 2, char: 2, int: 3, long: 4, float: 5, double: 6 };
const isNumericType = (t) => t in NUMERIC_RANK;

/** プリミティブの拡大変換（JLS 5.1.2） */
function widens(from, to) {
  if (from === to) return true;
  if (!isNumericType(from) || !isNumericType(to)) return false;
  if (to === 'char') return false;
  if (from === 'char') return NUMERIC_RANK[to] >= 3;
  if (to === 'short') return from === 'byte';
  return NUMERIC_RANK[from] < NUMERIC_RANK[to];
}

/** 2 項の数値の演算の結果の型 */
function promote(a, b) {
  if (a === 'double' || b === 'double') return 'double';
  if (a === 'float' || b === 'float') return 'float';
  if (a === 'long' || b === 'long') return 'long';
  return 'int';
}

/** 定数の int の値（定数式の縮小変換のため。分からなければ null） */
function constIntValue(n) {
  if (n.type === 'Literal' && (n.jtype === 'int' || n.jtype === 'char')) return Number(n.value);
  return null;
}

/**
 * 型 from の値を、型 to の変数に入れられるか（代入の変換。JLS 5.2）
 * @param {object} [node] 値の式（定数の縮小変換の判定に使う）
 */
/** コレクションの型どうしの継承（ArrayList は List・Collection の下。ADR-007・ADR-009） */
const COLL_SUPER = {
  ArrayList: ['List', 'Collection'], List: ['Collection'], Collection: [],
  HashSet: ['Set', 'Collection'], LinkedHashSet: ['HashSet', 'Set', 'Collection'], TreeSet: ['Set', 'Collection'], Set: ['Collection'],
  HashMap: ['Map'], LinkedHashMap: ['HashMap', 'Map'], TreeMap: ['Map'], Map: [], Entry: [], Iterator: [],
  SimpleEntry: ['Entry'], SimpleImmutableEntry: ['Entry'],   // AbstractMap の中のクラス（ADR-039）
  ConcurrentHashMap: ['Map'],   // java.util.concurrent（ADR-023 段階 2）
  // キュー・スタック（ADR-019）
  LinkedList: ['List', 'Deque', 'Queue', 'Collection'], Stack: ['List', 'Collection'],
  ArrayDeque: ['Deque', 'Queue', 'Collection'], PriorityQueue: ['Queue', 'Collection'], Deque: ['Queue', 'Collection'], Queue: ['Collection'],
};
// コレクションは Iterable（Iterable<Integer> xs = list; ADR-021）
for (const [k, v] of Object.entries(COLL_SUPER)) if (k === 'Collection' || v.includes('Collection')) v.push('Iterable');
const LIST_TYPES = new Set(['ArrayList', 'List', 'LinkedList', 'Stack']);
/** List でないキュー（ADR-019）。LinkedList・Stack はリストの型として調べ、キュー・スタックのメソッドは queueCallType で */
const QUEUE_TYPES = new Set(['Queue', 'Deque', 'ArrayDeque', 'PriorityQueue']);
/** new できるキュー・スタック（ADR-019） */
const QUEUE_CLASSES = new Set(['LinkedList', 'Stack', 'ArrayDeque', 'PriorityQueue']);
const SET_TYPES = new Set(['HashSet', 'LinkedHashSet', 'TreeSet', 'Set', 'Collection']);
const MAP_TYPES = new Set(['HashMap', 'LinkedHashMap', 'TreeMap', 'Map', 'ConcurrentHashMap']);
/** 拡張 for で繰り返せるコレクション（リスト・集合・values() の Collection） */
/**
 * 関数型インターフェース（ラムダ式・メソッド参照を入れられる型。ADR-010）：型引数 → 抽象メソッドの名前・引数の型・戻り値の型。
 * 型引数が分からないものは null（検査を見送る）
 */
const FUNCTIONAL = {
  Function: (a) => ({ name: 'apply', params: [a[0]], ret: a[1] }),
  BiFunction: (a) => ({ name: 'apply', params: [a[0], a[1]], ret: a[2] }),
  UnaryOperator: (a) => ({ name: 'apply', params: [a[0]], ret: a[0] }),
  BinaryOperator: (a) => ({ name: 'apply', params: [a[0], a[0]], ret: a[0] }),
  Predicate: (a) => ({ name: 'test', params: [a[0]], ret: 'boolean' }),
  BiPredicate: (a) => ({ name: 'test', params: [a[0], a[1]], ret: 'boolean' }),
  Consumer: (a) => ({ name: 'accept', params: [a[0]], ret: 'void' }),
  BiConsumer: (a) => ({ name: 'accept', params: [a[0], a[1]], ret: 'void' }),
  Supplier: (a) => ({ name: 'get', params: [], ret: a[0] }),
  IntBinaryOperator: () => ({ name: 'applyAsInt', params: ['int', 'int'], ret: 'int' }),
  IntUnaryOperator: () => ({ name: 'applyAsInt', params: ['int'], ret: 'int' }),
  IntPredicate: () => ({ name: 'test', params: ['int'], ret: 'boolean' }),
  IntFunction: (a) => ({ name: 'apply', params: ['int'], ret: a[0] }),
  IntConsumer: () => ({ name: 'accept', params: ['int'], ret: 'void' }),
  ToIntFunction: (a) => ({ name: 'applyAsInt', params: [a[0]], ret: 'int' }),
  ToDoubleFunction: (a) => ({ name: 'applyAsDouble', params: [a[0]], ret: 'double' }),
  DoubleUnaryOperator: () => ({ name: 'applyAsDouble', params: ['double'], ret: 'double' }),
  DoublePredicate: () => ({ name: 'test', params: ['double'], ret: 'boolean' }),
  DoubleConsumer: () => ({ name: 'accept', params: ['double'], ret: 'void' }),
  DoubleBinaryOperator: () => ({ name: 'applyAsDouble', params: ['double', 'double'], ret: 'double' }),
  Runnable: () => ({ name: 'run', params: [], ret: 'void' }),
  Comparator: (a) => ({ name: 'compare', params: [a[0], a[0]], ret: 'int' }),
  // Callable の call は Exception を投げてよい（本体の検査例外を捕まえなくてよい。ADR-023 段階 2）
  Callable: (a) => ({ name: 'call', params: [], ret: a[0], throws: ['Exception'] }),
};
/** 組み込みのインターフェースの抽象メソッド（関数型インターフェースのほか）。a は型引数 */
const BUILTIN_ABSTRACTS = {
  Iterable: (a) => [{ name: 'iterator', params: [], ret: `Iterator<${a[0]}>` }],
  Iterator: (a) => [{ name: 'hasNext', params: [], ret: 'boolean' }, { name: 'next', params: [], ret: a[0] }],
  AutoCloseable: () => [{ name: 'close', params: [], ret: 'void', throws: ['Exception'] }], Closeable: () => [{ name: 'close', params: [], ret: 'void', throws: ['IOException'] }],
  Comparable: (a) => [{ name: 'compareTo', params: [a[0]], ret: 'int' }],
};
/** 組み込みのインターフェース name の抽象メソッド { name, params, ret }（型引数がなければ Object。ADR-028） */
function builtinAbstracts(name, args) {
  const a = [0, 1, 2].map(i => args[i] ?? 'Object');
  return Object.hasOwn(BUILTIN_ABSTRACTS, name) ? BUILTIN_ABSTRACTS[name](a) : Object.hasOwn(FUNCTIONAL, name) ? [FUNCTIONAL[name](a)] : [];
}
/** 組み込みのインターフェースの型パラメータの名前（Function なら T0・T1） */
const builtinTypeParams = (name) => ['T0', 'T1', 'T2'].filter(t => new RegExp(`\\b${t}\\b`).test(JSON.stringify(builtinAbstracts(name, ['T0', 'T1', 'T2']))));
/** java.util.function のインターフェース（import が要る） */
const FUNCTION_PKG = new Set(Object.keys(FUNCTIONAL).filter(k => k !== 'Runnable' && k !== 'Comparator' && k !== 'Callable'));
/** 関数型インターフェースの、抽象メソッドでないメソッド（Comparator の reversed など）の戻り値の型 */
const FUNCTIONAL_DEFAULTS = {
  Comparator: { reversed: 'self', thenComparing: 'self', thenComparingInt: 'self', thenComparingDouble: 'self' },
  Predicate: { negate: 'self', and: 'self', or: 'self' },
  BiPredicate: { negate: 'self', and: 'self', or: 'self' },
  Function: { andThen: null, compose: null },
  BiFunction: { andThen: null },
  Consumer: { andThen: 'self' },
};

/**
 * 型 t が関数型インターフェースなら、その抽象メソッドの { name, params, ret }。そうでなければ null。
 * 自作のインターフェースは、抽象メソッドがちょうど 1 つのもの
 */
function fiDescriptor(t0, classes) {
  if (!t0 || typeof t0 !== 'string') return null;
  const t = dewild(t0);   // Function<? super T, ? extends R> のラムダ式は Function<T, R> として調べる（JLS 9.9。ADR-026）
  const base = baseType(t);
  // 型引数の _ は「分からない」（Stream の map(x -> …) の戻り値の型など。ADR-011）
  if (FUNCTIONAL[base] && !classes.has(base)) return FUNCTIONAL[base](typeArgs(t).map(x => (x === '_' ? null : x ?? null)));
  const cls = classes.get(base);
  // Iterable・AutoCloseable・Comparable も、抽象メソッドが 1 つなのでラムダ式を入れられる（Iterable<Integer> it = () -> xs.iterator();。ADR-031）
  if (!cls && Object.hasOwn(BUILTIN_ABSTRACTS, base)) {
    const abs = BUILTIN_ABSTRACTS[base]([typeArgs(t)[0] ?? 'Object']);
    return abs.length === 1 ? abs[0] : null;
  }
  if (!cls || cls.kind !== 'interface') return null;
  const order = lookupOrder(cls);
  const abs = order.flatMap(k => [...k.methods.values()].flat()).filter(m => !m.body && !m.static);
  // 組み込みの関数型インターフェースを継いだもの（interface R<F> extends Function<R<F>, F> { }）は、その抽象メソッド（台帳 XR-082）
  const inherited = order.filter(k => k.builtin && k.name !== 'Object')
    .flatMap(k => builtinAbstracts(k.name, superTypeArgs(cls, k.name, t) ?? []))
    .filter(a => !order.some(k => !k.builtin && (k.methods.get(a.name) ?? []).some(m => !m.static && m.paramTypes.length === a.params.length)));
  if (abs.length === 0 && inherited.length === 1) return { throws: [], ...inherited[0] };
  if (abs.length !== 1 || inherited.length) return null;
  // 総称のインターフェース（Transformer<String, Integer>）は、型引数で置き換える（ADR-025）
  const k = abs[0].cls;
  const map = k?.typeParams?.length ? classTypeMap(k.typeParams, k === cls ? t : superView(cls, k, t)) : null;
  const sub = (x) => (map && x ? substType(x, map) : x);
  return { name: abs[0].name, params: abs[0].paramTypes.map(sub), ret: sub(abs[0].returnType), throws: abs[0].throws ?? [] };
}

/** 外側のクラスの名前を付けて書く、Java のクラスの中のクラス（名前 → 外側のクラス。ADR-039） */
const NESTED_JDK = { SimpleEntry: 'AbstractMap', SimpleImmutableEntry: 'AbstractMap' };
/** 総称の static メソッド → [型パラメータの名前, 戻り値の型]（本物の宣言のとおり。合わない型に入れたときの javac の文面に使う） */
const STATIC_GENERIC = {
  'List.of': ['E', 'List<E>'], 'Set.of': ['E', 'Set<E>'], 'Map.of': ['K,V', 'Map<K,V>'], 'Map.entry': ['K,V', 'Entry<K,V>'], 'Map.ofEntries': ['K,V', 'Map<K,V>'],
  'Arrays.asList': ['T', 'List<T>'], 'Optional.of': ['T', 'Optional<T>'], 'Optional.ofNullable': ['T', 'Optional<T>'], 'Optional.empty': ['T', 'Optional<T>'], 'Stream.of': ['T', 'Stream<T>'],
};
/** Map.Entry と、その下の型（ADR-039） */
const ENTRY_TYPES = new Set(['Entry', 'SimpleEntry', 'SimpleImmutableEntry']);

/** ストリーム・Optional の型（ADR-011） */
const STREAM_TYPES = new Set(['Stream', 'IntStream', 'DoubleStream', 'Optional', 'OptionalInt', 'OptionalDouble']);

/** ラムダ式・メソッド参照のノードか */
const isFn = (n) => n && (n.type === 'LambdaExpression' || n.type === 'MethodReference');

/** javac のメッセージの、メソッドの持ち主の書き方（interface Map<K,V>・class HashSet<E>） */
const ownerText = (base) => `${/^(Map|Set|Collection|List|Queue|Deque)$/.test(base) ? 'interface' : 'class'} ${base}<${MAP_TYPES.has(base) ? 'K,V' : 'E'}>`;
const isIterableType = (t) => t !== null && (LIST_TYPES.has(baseType(t)) || SET_TYPES.has(baseType(t)) || QUEUE_TYPES.has(baseType(t)));

/** java.math.BigInteger か（自作の同じ名前のクラスがなければ。ADR-037） */
const isBigType = (t, classes) => t === 'BigInteger' && !classes.has(t);
/** java.time のクラスか（自作の同じ名前のクラスがなければ。ADR-038） */
const isTimeType = (t, classes) => typeof t === 'string' && Object.hasOwn(TIME, t) && !classes.has(t);
function assignable(from, to, classes, node) {
  if (from === '<lambda>') return to === null || fiDescriptor(to, classes) !== null;   // ラムダ式は関数型インターフェースに入る
  if (from === null || to === null || to === 'var') return true;
  if (from === to) return true;
  // キャプチャ（ADR-026）：CAP#n の値は上限の型として入る。CAP#n に入るのは、下限（? super X の X）に入るものと null だけ
  // 上限がラッパー型なら、取り出して基本型にも入る（int k = v.get();。JLS 5.1.8）
  if (isCap(from)) return to === 'Object' || assignable(captures.get(from).upper, to, classes);
  if (isCap(to)) return from === 'null' || (!!captures.get(to).lower && assignable(from, captures.get(to).lower, classes));
  // 型パラメータ（ADR-015）：T の値は Object と境界の型に入る。T の変数に入るのは T と null だけ
  if (tvars.has(from)) {
    if (to === 'Object') return true;
    const b = tvars.get(from);
    return !!b && assignable(b, to, classes);
  }
  if (tvars.has(to)) return from === 'null';
  if (isTimeType(from, classes) && TIME_SUPER[from]?.includes(to)) return true;
  if (isTimeType(from, classes) && baseType(to) === 'Comparable' && TIME_COMPARABLE[from]) return !typeArgs(to).length || argContained(TIME_COMPARABLE[from], typeArgs(to)[0], classes);
  // Comparable<String> c = "a";（String・ラッパー型は、自分と比べられる。ADR-032）
  if (baseType(to) === 'Comparable' && (from === 'String' || isBigType(from, classes) || BOXES[from] || BOXES[boxType(from)])) return !typeArgs(to).length || argContained(boxType(from), typeArgs(to)[0], classes);
  if (isPrimitiveType(to)) {
    // ラッパー型からの取り出し（Integer → int・long。アンボクシングのあと拡大変換。ADR-007）
    if (BOXES[from]) return widens(BOXES[from], to);
    if (widens(from, to)) return true;
    // 定数式の縮小（byte b = 10; char c = 65;）
    const c = node ? constIntValue(node) : null;
    if (c !== null && (from === 'int' || from === 'char')) {
      const range = { byte: [-128, 127], short: [-32768, 32767], char: [0, 65535], int: [-2147483648, 2147483647] }[to];
      if (range && c >= range[0] && c <= range[1]) return true;
    }
    return false;
  }
  if (from === 'null') return true;
  if (to === 'Object') return true;
  // Number には、数のラッパー型と、包めば数のラッパー型になるプリミティブ型が入る（ADR-026）
  if (to === 'Number' && isBigType(from, classes)) return true;   // ADR-037
  if (to === 'Number') return NUMBER_BOXES.has(from) || NUMBER_BOXES.has(boxType(from));
  if (isPrimitiveType(from)) return boxType(from) === to;   // ボクシング（int → Integer）
  // 参照型の配列は、要素の型が入るなら入る（Integer[] → Object[]・Number[]。int[] は Object[] に入らない。JLS 4.10.3、台帳 XR-069）
  if (isArrayType(from) && isArrayType(to)) {
    const fe = elemTypeOf(from), te = elemTypeOf(to);
    return !isPrimitiveType(fe) && !isPrimitiveType(te) && assignable(fe, te, classes);
  }
  if (isArrayType(from) || isArrayType(to)) return false;
  // ジェネリクス：型の名前が継承の関係にあり、型引数が同じ（<> や型引数なしはどれとも合う）
  const fb = baseType(from), tb = baseType(to);
  // 自作のクラスから、実装したインターフェースの型（RangeIterator → Iterator<Integer>。ADR-021）
  const ucls = classes.get(fb);
  if (ucls && fb !== tb && !COLL_SUPER[fb]) {
    if (!isSubtypeName(ucls, tb)) return false;
    const ta = typeArgs(to), fa = declaredSuperArgs(ucls, tb, from);
    return !ta.length || !fa || argsContained(fa, ta, classes);
  }
  if (fb !== from || tb !== to || COLL_SUPER[fb]) {
    if (!(fb === tb || (COLL_SUPER[fb] ?? []).includes(tb))) return false;
    const fa = typeArgs(from), ta = typeArgs(to);
    return fa.length === 0 || ta.length === 0 || argsContained(fa, ta, classes);
  }
  // クラスの継承・インターフェースの実装（Comparable<Student> は Comparable として見る）
  const fc = classes.get(baseType(from)) ?? BUILTIN_CLASSES.get(baseType(from));
  return !!fc && isSubtypeName(fc, baseType(to));
}

/**
 * 自作のクラス cls（型 t の値）が実装した、名前 name のインターフェース・上のクラスの型引数（class Range implements Iterable<Integer>
 * なら ['Integer']）。総称クラスは t の型引数で置き換える。書いていなければ null（ADR-021）
 */
function declaredSuperArgs(cls, name, t) {
  const r = superTypeArgs(cls, name, t);
  return r && r.length ? r : null;
}

/** 型 t の値を拡張 for で回したときの要素の型（自作の Iterable・Iterable<T>）。回せなければ undefined（ADR-021） */
function iterableElem(t, classes) {
  if (t === null) return undefined;
  if (baseType(t) === 'Iterable') return typeArgs(t)[0] ?? 'Object';
  const cls = classes.get(baseType(t));
  if (!cls || !isSubtypeName(cls, 'Iterable')) return undefined;
  return declaredSuperArgs(cls, 'Iterable', t)?.[0] ?? 'Object';
}

/** Integer などの式 node を、プリミティブの型 to の値として取り出す所に印を付ける（null なら評価器が NullPointerException にする） */
function markUnbox(node, from, to) {
  if (node && BOXES[from] && isPrimitiveType(to)) {
    Object.defineProperty(node, 'unboxFrom', { value: from, enumerable: false, configurable: true });
  }
}

/**
 * 型の合わない初期化・代入。ジェネリクスのメソッドの結果（stream().map(…)・collect(…)）は、javac が型変数の推論の文面で書く（ADR-011）
 */
function incompatibleValue(from, to, node) {
  const name = node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' ? node.callee.property.name : null;
  if ((name === 'map' || name === 'mapToObj') && from?.startsWith('Stream')) {
    return err(`ストリーム（${from}）は ${to} の変数に入れられません（リストにするには collect(Collectors.toList()) か toList() を使います）`, node.loc,
      `incompatible types: no instance(s) of type variable(s) R exist so that Stream<R> conforms to ${to}`);
  }
  if (name === 'collect' && from && baseType(from) === baseType(to)) {
    return err(`集めた結果（${from}）は ${to} の変数に入れられません（要素の型が違います）`, node.loc, 'incompatible types: inference variable T has incompatible bounds');
  }
  // List.of(…)・Set.of(…) の要素の型が、入れる先の要素の型と合わない（ADR-026）
  if (name === 'of' && /^(List|Set)$/.test(node.callee.object.name ?? '') && from && baseType(from) === baseType(to)) {
    return err(`${node.callee.object.name}.of(…) の結果（${from}）は ${to} の変数に入れられません（要素の型が違います）`, node.loc,
      'incompatible types: inference variable E has incompatible bounds');
  }
  // Arrays.asList(…) の要素の型が、入れる先のリストの要素の型と合わない（ADR-024）
  if (name === 'asList' && node.callee.object.name === 'Arrays' && from && baseType(from) === baseType(to)) {
    return err(`Arrays.asList(…) の結果（${from}）は ${to} の変数に入れられません（要素の型が違います。int[] は 1 つの要素になります）`, node.loc,
      'incompatible types: inference variable T has incompatible bounds');
  }
  // ArrayList<String> x = List.of("a");：総称の static メソッドの結果の型（List<E>）が、E をどう決めても入れる先の型にならない。javac は推論の文面で書く
  const gen = name && node.callee.object.type === 'Identifier' ? STATIC_GENERIC[`${node.callee.object.name}.${name}`] : null;
  if (gen && from && to && baseType(from) !== baseType(to) && !(COLL_SUPER[baseType(from)] ?? []).includes(baseType(to))) {
    return err(`${node.callee.object.name}.${name}(…) の結果（${from}）は ${to} の変数に入れられません`, node.loc,
      `incompatible types: no instance(s) of type variable(s) ${gen[0]} exist so that ${gen[1]} conforms to ${to}`);
  }
  // int n = Objects.requireNonNull("a")：T は参照型なので、javac は推論の文面で書く（ADR-030）
  if (/^requireNonNull(Else)?$/.test(name ?? '') && node.callee.object.name === 'Objects') {
    return err(`Objects.${name}(…) の結果（${from}）は ${to} の変数に入れられません`, node.loc, 'incompatible types: inference variable T has incompatible bounds');
  }
  // String s = new ArrayList<>();：<> の中身が決められない
  if (node?.type === 'NewExpression' && node.genericType?.endsWith('<>') && !node.anonymous) {
    return err(`${from.replace(/<.*>/, '')} は ${to} の変数に入れられません（new ${node.genericType} の < > の中身が決まりません）`, node.loc, `incompatible types: cannot infer type arguments for ${node.genericType}`);
  }
  return incompatible(from, to, node.loc);
}

function incompatible(from, to, loc) {
  if (isNumericType(from) && isNumericType(to)) {
    return err(`${from} の値を ${to} の変数に入れると、値が失われるおそれがあります（入れるなら (${to}) でキャストします）`, loc,
      `incompatible types: possible lossy conversion from ${from} to ${to}`);
  }
  // 型引数だけが違う総称の型（List<Integer> → List<Number>）。総称の型は不変なので、読むだけならワイルドカードを勧める（ADR-026）
  const fa = typeArgs(from ?? ''), ta = typeArgs(to ?? '');
  if (fa.length === 1 && ta.length === 1 && !wildOf(ta[0]) && fa[0] !== ta[0] && !isCap(fa[0]) && assignableType(fa[0], ta[0])) {
    return err(`${from} は ${to} に入れられません（型引数が違う総称の型は、親子の関係になりません）。読むだけなら ${baseType(to)}<? extends ${ta[0]}> と書きます`, loc,
      `incompatible types: ${from} cannot be converted to ${to}`);
  }
  return err(`${from} の値は ${to} の変数に入れられません`, loc, `incompatible types: ${from} cannot be converted to ${to}`);
}

// ── 組み込みのメソッドの戻り値の型（分からないものは null） ─────────────────

const STRING_METHODS = {
  length: 'int', charAt: 'char', substring: 'String', indexOf: 'int', lastIndexOf: 'int', equals: 'boolean',
  equalsIgnoreCase: 'boolean', compareTo: 'int', isEmpty: 'boolean', isBlank: 'boolean', contains: 'boolean',
  startsWith: 'boolean', endsWith: 'boolean', toUpperCase: 'String', toLowerCase: 'String', trim: 'String', strip: 'String', stripLeading: 'String', stripTrailing: 'String',
  concat: 'String', repeat: 'String', replace: 'String', toCharArray: 'char[]', split: 'String[]', hashCode: 'int',
  toString: 'String', intern: 'String', formatted: 'String',
};

/**
 * List.of・Set.of・Stream.of・Arrays.asList(要素…) の要素の型。みな同じ型（int と Integer は同じに数える）ならその型。
 * 空の List.of() などの Object の型引数は、代入先から決まるので、ほかの要素の型に合わせる（List.of(List.of(1, 2), List.of()) は
 * List<Integer> の要素。ADR-011 追記）。ほかは Object
 */
function ofElemType(args) {
  if (!args.length || args.some(a => !a)) return 'Object';
  if (args.length === 1 && isArrayType(args[0]) && !isPrimitiveType(elemTypeOf(args[0]))) return elemTypeOf(args[0]);   // List.of(配列) は要素の並び
  const ts = [...new Set(args.map(boxType))];
  if (ts.length === 1) return ts[0];
  const base = baseType(ts[0]);
  const typed = ts.filter(t => !(typeArgs(t).length && typeArgs(t).every(x => x === 'Object')));
  if (ts.every(t => baseType(t) === base) && new Set(typed).size === 1) return typed[0];
  return 'Object';
}

/**
 * Math のメソッドの引数の形（本物の宣言の順）と戻り値の型。rets は形ごとの型で、書かなければ引数の型と同じ
 * （abs・max・addExact など）。float の形は、round(int) が round(float) を選んで int を返すために要る
 */
const D1 = { params: [['double']], rets: ['double'] };
const D2 = { params: [['double', 'double']], rets: ['double'] };
const NUM1 = { params: [['int'], ['long'], ['float'], ['double']] };
const NUM2 = { params: [['int', 'int'], ['long', 'long'], ['float', 'float'], ['double', 'double']] };
const EXACT1 = { params: [['int'], ['long']] };
const EXACT2 = { params: [['int', 'int'], ['long', 'long']] };
const FLOOR = [['int', 'int'], ['long', 'int'], ['long', 'long']];
// ほかのクラスと親子の関係を持たない、組み込みのクラス（== で比べられる相手を決める。ADR-037）
const SOLID = new Set([...Object.keys(BOXES), 'String', 'StringBuilder', 'BigInteger', ...Object.keys(TIME)]);

const MATH_METHODS = {
  sqrt: D1, cbrt: D1, floor: D1, ceil: D1, sin: D1, cos: D1, tan: D1, log: D1, log10: D1, exp: D1,
  pow: D2, hypot: D2, atan2: D2, random: { params: [[]], rets: ['double'] },
  round: { params: [['float'], ['double']], rets: ['int', 'long'] },
  abs: NUM1, max: NUM2, min: NUM2,
  floorDiv: { params: FLOOR, rets: ['int', 'long', 'long'] }, floorMod: { params: FLOOR, rets: ['int', 'int', 'long'] },
  addExact: EXACT2, subtractExact: EXACT2, multiplyExact: EXACT2,
  incrementExact: EXACT1, decrementExact: EXACT1, negateExact: EXACT1, absExact: EXACT1,
  toIntExact: { params: [['long']], rets: ['int'] },
};
/** 引数の型に当てはまる最初の形の番号（なければ -1）。分からない型（null）は何にでも当てはまる */
const mathForm = (m, args) => m.params.findIndex(ps => ps.length === args.length && ps.every((p, i) => args[i] === null || widens(unboxType(args[i]), p)));
/** 戻り値の型。形によって型が違い、引数の型が分からなければ null */
function mathReturn(m, args) {
  if (m.rets?.length === 1) return m.rets[0];
  const i = args.includes(null) ? -1 : mathForm(m, args);
  return i < 0 ? null : m.rets?.[i] ?? m.params[i][0];
}

/** 文字列や数をラッパー型にするメソッドの引数の形（Long.valueOf(true) や Integer.parseInt(5) は誤り。台帳 XR-069） */
const L1 = { params: [['long']] }, L2 = { params: [['long', 'long']] };
const WRAPPER_STATIC = {
  BigInteger: { valueOf: { overloaded: true, params: [['long']] } },   // ADR-037
  Integer: { parseInt: { params: [['String'], ['String', 'int']] }, valueOf: { params: [['String'], ['String', 'int'], ['int']] } },
  Long: {
    parseLong: { params: [['String'], ['String', 'int']] }, valueOf: { params: [['String'], ['String', 'int'], ['long']] },
    toString: { params: [['long'], ['long', 'int']] }, toBinaryString: L1, toHexString: L1, compare: L2, sum: L2, max: L2, min: L2,
  },
  Double: { parseDouble: { params: [['String']] }, valueOf: { params: [['String'], ['double']] } },
};

/** java.util.Objects の static メソッド（ADR-030）。hash は可変長引数なので、引数を見ない。requireNonNull は 1 つ目の引数の型を返す */
const OBJECTS_STATIC = {
  equals: { params: [['Object', 'Object']], ret: 'boolean' }, hashCode: { params: [['Object']], ret: 'int' },
  toString: { params: [['Object'], ['Object', 'String']], ret: 'String' },
  isNull: { params: [['Object']], ret: 'boolean' }, nonNull: { params: [['Object']], ret: 'boolean' },
  requireNonNull: { params: [['Object'], ['Object', 'String'], ['Object', 'Supplier<String>']], ret: 'Object' },
  requireNonNullElse: { params: [['Object', 'Object']], ret: 'Object' },
};
const STATIC_RETURNS = {
  BigInteger: { valueOf: 'BigInteger' },
  ...Object.fromEntries(Object.entries(TIME).map(([k, c]) => [k, Object.fromEntries(Object.entries(c.statics).map(([n, m]) => [n, m.ret]))])),   // ADR-038
  Objects: { hash: 'int', ...Object.fromEntries(Object.entries(OBJECTS_STATIC).map(([k, m]) => [k, m.ret])) },
  Math: Object.fromEntries(Object.entries(MATH_METHODS).map(([k, m]) => [k, (args) => mathReturn(m, args)])),
  Thread: { sleep: 'void', currentThread: 'Thread' },   // ADR-023
  Integer: { parseInt: 'int', valueOf: 'Integer', toString: 'String', toBinaryString: 'String', toHexString: 'String', compare: 'int', sum: 'int', max: 'int', min: 'int' },
  Long: { parseLong: 'long', valueOf: 'Long', toString: 'String', toBinaryString: 'String', toHexString: 'String', compare: 'int', sum: 'long', max: 'long', min: 'long' },
  Double: { parseDouble: 'double', valueOf: 'Double', toString: 'String', isNaN: 'boolean', compare: 'int' },
  Character: {
    valueOf: 'Character', toString: 'String',
    isDigit: 'boolean', isLetter: 'boolean', isLetterOrDigit: 'boolean', isUpperCase: 'boolean', isLowerCase: 'boolean',
    isWhitespace: 'boolean', getNumericValue: 'int',
    // toUpperCase(int)・toLowerCase(int) は int を返す（コードポイント）
    toUpperCase: ([t]) => (unboxType(t ?? 'char') === 'char' ? 'char' : 'int'), toLowerCase: ([t]) => (unboxType(t ?? 'char') === 'char' ? 'char' : 'int'),
  },
  String: { valueOf: 'String', format: 'String', join: 'String' },
  Arrays: {
    toString: 'String', sort: 'void', fill: 'void', deepToString: 'String',
    // Arrays.asList(配列)：参照型の配列なら List<要素>、int[] などは本物と同じく 1 つの要素の List<int[]>。要素を並べたら List.of と同じ（ADR-024）
    asList: (args) => {
      if (args.length === 0) return null;   // Arrays.asList() の T は代入先から決まる（分からない型として通す）
      if (args.length === 1 && args[0] && isArrayType(args[0])) return isPrimitiveType(elemTypeOf(args[0])) ? `List<${args[0]}>` : `List<${elemTypeOf(args[0])}>`;
      return `List<${ofElemType(args)}>`;
    },
    stream: (args) => (args[0] === 'int[]' ? 'IntStream' : args[0] === 'double[]' ? 'DoubleStream' : args[0] && isArrayType(args[0]) ? `Stream<${elemTypeOf(args[0])}>` : 'Stream'),
  },
  List: { of: (args) => `List<${ofElemType(args)}>` },
  Set: { of: (args) => `Set<${ofElemType(args)}>` },
  Map: {
    of: (args) => {
      const same = (k) => { const ts = args.filter((_, i) => i % 2 === k); return ts.length && ts.every(a => a === ts[0]) && ts[0] ? boxType(ts[0]) : 'Object'; };
      return `Map<${same(0)},${same(1)}>`;
    },
    entry: (args) => `Entry<${args[0] ? boxType(args[0]) : 'Object'},${args[1] ? boxType(args[1]) : 'Object'}>`,
  },
  Stream: {
    of: (args) => `Stream<${ofElemType(args)}>`,
    iterate: (args) => (args[0] ? `Stream<${boxType(args[0])}>` : 'Stream'), empty: 'Stream',
  },
  Optional: { of: (args) => (args[0] ? `Optional<${boxType(args[0])}>` : 'Optional'), ofNullable: (args) => (args[0] && args[0] !== 'null' ? `Optional<${boxType(args[0])}>` : 'Optional'), empty: 'Optional' },
  IntStream: { range: 'IntStream', rangeClosed: 'IntStream', of: 'IntStream', iterate: 'IntStream' },
  Collectors: {
    toList: 'Collector:toList', toSet: 'Collector:toSet', joining: 'Collector:joining', counting: 'Collector:counting',
    summingInt: 'Collector:summingInt', averagingInt: 'Collector:averagingInt', groupingBy: 'Collector:groupingBy',
    partitioningBy: 'Collector:partitioningBy', toMap: 'Collector:toMap',
  },
  Comparator: {
    comparing: 'Comparator', comparingInt: 'Comparator', comparingDouble: 'Comparator', naturalOrder: 'Comparator', reverseOrder: 'Comparator',
  },
  // Executors（ADR-023 段階 2）
  Executors: { newFixedThreadPool: 'ExecutorService', newSingleThreadExecutor: 'ExecutorService' },
  Collections: {
    reverseOrder: 'Comparator',
    sort: 'void', reverse: 'void', swap: 'void', frequency: 'int', shuffle: 'void',
    max: (args) => (args[0] ? typeArgs(args[0])[0] ?? null : null),
    min: (args) => (args[0] ? typeArgs(args[0])[0] ?? null : null),
  },
};
const STATIC_FIELDS = {
  Integer: { MAX_VALUE: 'int', MIN_VALUE: 'int' },
  Long: { MAX_VALUE: 'long', MIN_VALUE: 'long' },
  Double: { MAX_VALUE: 'double', MIN_VALUE: 'double', POSITIVE_INFINITY: 'double', NEGATIVE_INFINITY: 'double', NaN: 'double' },
  Math: { PI: 'double', E: 'double' },
  BigInteger: { ZERO: 'BigInteger', ONE: 'BigInteger', TWO: 'BigInteger', TEN: 'BigInteger' },   // ADR-037
  ...Object.fromEntries(Object.entries(TIME).map(([k, c]) => [k, Object.fromEntries(Object.entries(c.fields).map(([n, [t]]) => [n, t]))])),   // ADR-038
  System: { out: 'PrintStream', in: 'InputStream' },
  TimeUnit: Object.fromEntries(['NANOSECONDS', 'MICROSECONDS', 'MILLISECONDS', 'SECONDS', 'MINUTES', 'HOURS', 'DAYS'].map(k => [k, 'TimeUnit'])),
};
const BUILTIN_NAMES = new Set(Object.keys({ ...STATIC_RETURNS, ...STATIC_FIELDS }));

/** StringBuilder のメソッドの戻り値の型（ADR-007） */
const SB_METHODS = {
  append: 'StringBuilder', insert: 'StringBuilder', reverse: 'StringBuilder', deleteCharAt: 'StringBuilder', delete: 'StringBuilder',
  toString: 'String', length: 'int', charAt: 'char', setCharAt: 'void', indexOf: 'int', isEmpty: 'boolean', setLength: 'void',
  equals: 'boolean', hashCode: 'int',
};

/** ラッパー型（Integer など）のインスタンスのメソッドの戻り値の型（ADR-007） */
/** addAll を書いてあるクラス（javac の文面に出る。HashSet は AbstractCollection のものを使う。ADR-026） */
const ADDALL_OWNER = {
  HashSet: 'class AbstractCollection<E#1>', LinkedHashSet: 'class AbstractCollection<E#1>', PriorityQueue: 'class AbstractQueue<E#1>', Queue: 'interface Collection<E#1>',
};
/** Thread のメソッド：受け取れる引数の形と戻り値の型（ADR-023） */
const THREAD_METHODS = {
  start: { params: [[]], ret: 'void' }, run: { params: [[]], ret: 'void' }, join: { params: [[], ['long']], ret: 'void' },
  getName: { params: [[]], ret: 'String' }, setName: { params: [['String']], ret: 'void' }, isAlive: { params: [[]], ret: 'boolean' },
};
/** Thread の static メソッド（ADR-023） */
const THREAD_STATIC = { sleep: { params: [['long']], ret: 'void' }, currentThread: { params: [[]], ret: 'Thread' } };
/** AtomicInteger のメソッド（ADR-023） */
const ATOMIC_METHODS = {
  get: { params: [[]], ret: 'int' }, intValue: { params: [[]], ret: 'int' }, set: { params: [['int']], ret: 'void' },
  incrementAndGet: { params: [[]], ret: 'int' }, getAndIncrement: { params: [[]], ret: 'int' },
  decrementAndGet: { params: [[]], ret: 'int' }, getAndDecrement: { params: [[]], ret: 'int' },
  addAndGet: { params: [['int']], ret: 'int' }, getAndAdd: { params: [['int']], ret: 'int' }, getAndSet: { params: [['int']], ret: 'int' },
  compareAndSet: { params: [['int', 'int']], ret: 'boolean' }, toString: { params: [[]], ret: 'String' },
};
/** 段階 2（ADR-023 追記）のメソッド：受け取れる引数の形・戻り値の型・投げうる検査例外（throws） */
const EXECUTORS_STATIC = { newFixedThreadPool: { params: [['int']], ret: 'ExecutorService' }, newSingleThreadExecutor: { params: [[]], ret: 'ExecutorService' } };
const EXECUTOR_METHODS = {
  shutdown: { params: [[]], ret: 'void' }, isShutdown: { params: [[]], ret: 'boolean' }, isTerminated: { params: [[]], ret: 'boolean' },
  awaitTermination: { params: [['long', 'TimeUnit']], ret: 'boolean', throws: ['InterruptedException'] }, close: { params: [[]], ret: 'void' },
};
const FUTURE_METHODS = {
  get: { params: [[], ['long', 'TimeUnit']], ret: 'T', throws: ['InterruptedException', 'ExecutionException'] }, isDone: { params: [[]], ret: 'boolean' },
};
const LATCH_METHODS = {
  countDown: { params: [[]], ret: 'void' }, getCount: { params: [[]], ret: 'long' },
  await: { params: [[], ['long', 'TimeUnit']], ret: 'void', throws: ['InterruptedException'] },
};
const LOCK_METHODS = {
  lock: { params: [[]], ret: 'void' }, unlock: { params: [[]], ret: 'void' }, tryLock: { params: [[]], ret: 'boolean' },
};
const RLOCK_METHODS = {
  ...LOCK_METHODS, isLocked: { params: [[]], ret: 'boolean' }, isHeldByCurrentThread: { params: [[]], ret: 'boolean' }, getHoldCount: { params: [[]], ret: 'int' },
};
/** Object のメソッドの戻り値の型（表にないとき） */
const OBJECT_RETURNS = { equals: 'boolean', hashCode: 'int', toString: 'String' };
/** 例外のクラスが Throwable から継ぐメソッド（自作の例外の中で、受け手なしで getMessage() と書ける） */
const THROWABLE_RETURNS = { getMessage: 'String', getCause: 'Throwable', getSuppressed: 'Throwable[]', addSuppressed: 'void' };
/** getClass() の値（Class<?>）のメソッド（ADR-029） */
const CLASS_METHODS = {
  getName: { params: [[]], ret: 'String' }, getSimpleName: { params: [[]], ret: 'String' }, toString: { params: [[]], ret: 'String' },
  isInstance: { params: [['Object']], ret: 'boolean' },   // Dog.class.isInstance(x)（ADR-030）
};
/**
 * @Override を付けて書き換えられる、組み込みのクラス・インターフェースのメソッド（引数の型）。抽象メソッドは builtinAbstracts から。
 * null は引数を見ない（既定のメソッドなど。使えないものを書いても、書き間違いとは言わない。ADR-029）
 */
const OVERRIDABLE = {
  Object: { equals: 'Object', hashCode: '', toString: '', clone: '', finalize: '' },
  Throwable: { getMessage: '', getLocalizedMessage: '', getCause: '', initCause: 'Throwable', fillInStackTrace: '', getStackTrace: '', printStackTrace: null },
  Thread: { run: '', start: '', interrupt: '', isInterrupted: '' },
  Iterator: { remove: '', forEachRemaining: null }, Iterable: { forEach: null, spliterator: '' },
  Comparator: { reversed: '', thenComparing: null, thenComparingInt: null, thenComparingDouble: null, thenComparingLong: null },
};
/** Object の wait・notify・notifyAll（どの参照型の値でも呼べる） */
const MONITOR_METHODS = {
  wait: { params: [[], ['long']], ret: 'void', throws: ['InterruptedException'] }, notify: { params: [[]], ret: 'void' }, notifyAll: { params: [[]], ret: 'void' },
};

/** Number に入るラッパー型（ADR-026） */
const NUMBER_BOXES = new Set(['Integer', 'Long', 'Double', 'Short', 'Byte']);
/** Number のメソッドの戻り値の型（ADR-026） */
const NUMBER_METHODS = {
  intValue: 'int', longValue: 'long', doubleValue: 'double', shortValue: 'short', byteValue: 'byte', equals: 'boolean', toString: 'String', hashCode: 'int',
};
const WRAPPER_METHODS = {
  equals: 'boolean', compareTo: 'int', intValue: 'int', longValue: 'long', doubleValue: 'double', charValue: 'char',
  booleanValue: 'boolean', toString: 'String', hashCode: 'int',
};

/** enum の定数のメソッドの戻り値の型（ADR-008） */
const ENUM_METHODS = { name: 'String', ordinal: 'int', compareTo: 'int', equals: 'boolean', toString: 'String', hashCode: 'int' };

/** Scanner のメソッドの戻り値の型（ADR-005） */
const SCANNER_METHODS = {
  nextInt: 'int', nextLong: 'long', nextDouble: 'double', nextBoolean: 'boolean', next: 'String', nextLine: 'String',
  hasNext: 'boolean', hasNextInt: 'boolean', hasNextDouble: 'boolean', hasNextLine: 'boolean', close: 'void',
};

/**
 * java.util.Random のメソッド：受け取れる引数の形と戻り値の型（ADR-022）。
 * ここにない本物のメソッド（nextFloat・nextBytes・ints など）は「まだ対応していない」にする
 */
const RANDOM_METHODS = {
  nextInt: { params: [[], ['int'], ['int', 'int']], ret: 'int' },
  nextLong: { params: [[]], ret: 'long' },
  nextDouble: { params: [[]], ret: 'double' },
  nextBoolean: { params: [[]], ret: 'boolean' },
  nextGaussian: { params: [[]], ret: 'double' },
  setSeed: { params: [['long']], ret: 'void' },
};

/** java.util のクラス（import が要る） */
const JAVA_UTIL = new Set(['Scanner', 'Random', 'Arrays', 'ArrayList', 'List', 'Collections', 'Collection', 'Objects', 'Comparator', 'Optional', 'OptionalInt', 'OptionalDouble',
  'Map', 'HashMap', 'TreeMap', 'LinkedHashMap', 'Set', 'HashSet', 'TreeSet', 'LinkedHashSet', 'Iterator',
  'Queue', 'Deque', 'LinkedList', 'Stack', 'ArrayDeque', 'PriorityQueue']);

/** java.math のクラス（import が要る。ADR-037） */
const JAVA_MATH = new Set(['BigInteger']);
/** java.time のクラス → パッケージ（import が要る。ADR-038） */
const JAVA_TIME = { ...Object.fromEntries(Object.entries(TIME).map(([k, c]) => [k, c.pkg])),
  DateTimeException: 'java.time', DateTimeParseException: 'java.time.format', UnsupportedTemporalTypeException: 'java.time.temporal' };
/** java.io のクラス（import が要る。try (資源) の Closeable と、その close() の IOException。ADR-020） */
const JAVA_IO = new Set(['Closeable', 'IOException']);
/** java.util.concurrent.atomic のクラス（import が要る。ADR-023） */
const JAVA_ATOMIC = new Set(['AtomicInteger']);
/** java.util.concurrent・java.util.concurrent.locks のクラス（import が要る。ADR-023 段階 2） */
const JAVA_CONCURRENT = new Set(['ExecutorService', 'Executors', 'Future', 'Callable', 'CountDownLatch', 'ConcurrentHashMap', 'TimeUnit',
  'ExecutionException', 'TimeoutException', 'RejectedExecutionException']);
const JAVA_LOCKS = new Set(['ReentrantLock', 'Lock']);

/** java.util.stream のクラス（import が要る。ADR-011） */
const STREAM_PKG = new Set(['Stream', 'IntStream', 'DoubleStream', 'Collectors']);

/** import した java.util・java.util.function・java.util.stream のクラスの名前（import java.util.*; はすべて） */
function importedUtil(imports) {
  const out = new Set();
  for (const line of imports ?? []) {
    const tm = line.match(/^import\s+(java\.time(?:\.\w+)?)\.(\*|[A-Z]\w*)\s*;/);
    if (tm) { if (tm[2] === '*') Object.keys(JAVA_TIME).filter(n => JAVA_TIME[n] === tm[1]).forEach(n => out.add(n)); else out.add(tm[2]); continue; }
    const m = line.match(/^import\s+java\.(?:util\.(?:(function|stream|concurrent\.atomic|concurrent\.locks|concurrent)\.)?|(io|math)\.)(\*|\w+)\s*;/);
    if (!m) continue;
    const all = m[2] === 'io' ? JAVA_IO : m[2] === 'math' ? JAVA_MATH : m[1] === 'function' ? FUNCTION_PKG : m[1] === 'stream' ? STREAM_PKG : m[1] === 'concurrent.atomic' ? JAVA_ATOMIC
      : m[1] === 'concurrent.locks' ? JAVA_LOCKS : m[1] === 'concurrent' ? JAVA_CONCURRENT : JAVA_UTIL;
    if (m[3] === '*') all.forEach(n => out.add(n)); else out.add(m[3]);
  }
  return out;
}

/** case に型パターンがあるか（ADR-020） */
const hasPattern = (c) => c.tests.some(t => t.type === 'TypePattern');

// ── return の忘れ（文が「最後まで進めるか」。JLS 14.22 の簡略版） ───────────

const isTrueLiteral = (n) => n && n.type === 'Literal' && n.jtype === 'boolean' && n.value === true;

const LOOP_TYPES = /^(WhileStatement|DoWhileStatement|ForStatement|ForOfStatement)$/;
const BREAK_TARGETS = /^(WhileStatement|DoWhileStatement|ForStatement|ForOfStatement|SwitchStatement)$/;

/**
 * 文（ループ・switch の本体・case の並び）の中に、その文 s 自身を抜ける break があるか。
 * ラベルなしの break は、入れ子のループ・switch の中のものを数えない。ラベルつきの break は、s のラベル（labels）へのものを、
 * 入れ子の深さによらず数える（ADR-027）。unlabeled：ラベルなしの break を数えるか
 */
function hasBreak(n, labels = [], unlabeled = true) {
  return hasJumpTo(n, 'BreakStatement', BREAK_TARGETS, labels, unlabeled);
}

/** 同じく、その文自身に対する continue があるか（ラベルなしは、入れ子のループの中のものを数えない） */
function hasContinue(n, labels = []) {
  return hasJumpTo(n, 'ContinueStatement', LOOP_TYPES, labels, true);
}

function hasJumpTo(n, type, targets, labels, unlabeled) {
  if (!n || typeof n !== 'object') return false;
  if (Array.isArray(n)) return n.some(x => hasJumpTo(x, type, targets, labels, unlabeled));
  if (n.type === type) return n.label ? labels.some(l => l.name === n.label) : unlabeled;
  const inner = unlabeled && !targets.test(n.type);
  for (const k of Object.keys(n)) {
    if (k === 'loc' || k === 'end' || k === 'range') continue;
    if (hasJumpTo(n[k], type, targets, labels, inner)) return true;
  }
  return false;
}

/** ラベル: 文 の中に、そのラベルへの break があるか（ラベルの付いた文の後へ抜けられる。ADR-027） */
const breaksToLabel = (s) => !!s?.labels && hasBreak(s, s.labels, false);

function canComplete(s) {
  return canCompleteInner(s) || breaksToLabel(s);
}

function canCompleteInner(s) {
  if (!s) return true;
  const L = s.labels ?? [];
  switch (s.type) {
    case 'ReturnStatement': case 'ThrowStatement': case 'BreakStatement': case 'ContinueStatement': case 'YieldStatement': return false;
    case 'BlockStatement': return s.body.every(canComplete);
    case 'IfStatement': return !s.alternate || canComplete(s.consequent) || canComplete(s.alternate);
    case 'WhileStatement': return !isTrueLiteral(s.test) || hasBreak(s.body, L);
    case 'DoWhileStatement': return ((canComplete(s.body) || hasContinue(s.body, L)) && !isTrueLiteral(s.test)) || hasBreak(s.body, L);
    case 'ForStatement': return (s.test !== null && !isTrueLiteral(s.test)) || hasBreak(s.body, L);
    case 'SwitchStatement': {
      if (!s.cases.some(c => c.default) && !s.exhaustive) return true;
      if (s.cases.some(c => hasBreak(c.consequent, L))) return true;
      if (s.arrow) return s.cases.some(c => c.consequent.every(canComplete));
      const last = s.cases[s.cases.length - 1];
      return last.consequent.every(canComplete);
    }
    case 'SynchronizedStatement': return canComplete(s.body);   // ADR-023
    case 'TryStatement':
      if (s.finalizer && !canComplete(s.finalizer)) return false;
      return canComplete(s.block) || s.handlers.some(h => canComplete(h.body));
  }
  return true;
}

// ── ラベル（JLS 14.7・14.15・14.16。ADR-027） ─────────────────────────────

/** ラベルの誤り（javac と同じ）：囲む文にないラベル・ループでないラベルへの continue・外側と同じ名前のラベル */
function checkLabels(body) {
  const walk = (n, active) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(x => walk(x, active)); return; }
    // ラムダ式の本体からは、外側のラベルは見えない（javac も undefined label）
    if (n.type === 'LambdaExpression') { walk(n.body, []); return; }
    let act = active;
    const labels = n.labels ?? [];
    labels.forEach((l, i) => {
      if (act.some(a => a.name === l.name)) {
        throw err(`ラベル ${l.name} は、外側の文でもう使っています（入れ子の文には別の名前のラベルを付けます）`, l.loc, `label ${l.name} already in use`);
      }
      // ループのラベルは、ループに直接付けたもの（a: b: for の a は、ラベル付きの文 b: … に付いているので、ループのラベルではない。javac と同じ）
      act = [...act, { name: l.name, loop: i === labels.length - 1 && LOOP_TYPES.test(n.type) }];
    });
    if ((n.type === 'BreakStatement' || n.type === 'ContinueStatement') && n.label) {
      const t = act.findLast(a => a.name === n.label);
      if (!t) {
        throw err(`ラベル ${n.label} が見つかりません（break・continue のラベルは、その文を囲む文に付けたものだけを使えます）`, n.loc, `undefined label: ${n.label}`);
      }
      if (n.type === 'ContinueStatement' && !t.loop) {
        throw err(`ラベル ${n.label} はループに付いていないので、continue では使えません（continue のラベルは for・while・do に付けます）`, n.loc, `not a loop label: ${n.label}`);
      }
    }
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'end' || k === 'range') continue;
      walk(n[k], act);
    }
  };
  walk(body, []);
}

// ── 確実な代入（JLS 16 章の簡略版）と到達できない文（JLS 14.22） ─────────────────
//
// 初期化子なしで宣言したローカル変数（int y;）を、どの道筋でも値を入れる前に使っていないかを調べる。
// 状態は「確実に値が入っている変数の集合」。ALL は「ここには来ない」（return・break のあと）で、どの集合とも交わりが相手になる。
// 誤ってエラーにしないことを優先し、switch・ループの break・finally は、値が入りうる変数を入っているものとして扱う（ゆるめ）。

const ALL = Symbol('unreachable');
const inter = (a, b) => (a === ALL ? b : b === ALL ? a : new Set([...a].filter(x => b.has(x))));
const union = (a, b) => (a === ALL || b === ALL ? ALL : new Set([...a, ...b]));
const plus = (a, name) => (a === ALL ? ALL : new Set([...a, name]));

/** 文・式の中で、= で値を入れているローカル変数の名前 */
function assignedNames(n, out = new Set()) {
  if (!n || typeof n !== 'object') return out;
  if (Array.isArray(n)) { n.forEach(x => assignedNames(x, out)); return out; }
  if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier') out.add(n.left.name);
  if (n.type === 'VariableDeclarator' && n.init) out.add(n.id.name);
  for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'end' && k !== 'range') assignedNames(n[k], out);
  return out;
}

/**
 * メソッドの本体の確実な代入と到達できない文を調べる。誤りがあれば JavaCompileError を投げる
 * @param {object} body BlockStatement
 * @param {string[]} params 引数の名前（はじめから値が入っている）
 */
function checkFlow(body, params) {
  const tracked = new Set();   // 初期化子なしで宣言した変数

  const use = (name, loc, da) => {
    if (tracked.has(name) && da !== ALL && !da.has(name)) {
      throw err(`変数 ${name} に値を入れる前に使っています（どの道筋を通っても、使う前に値が入るようにします）`, loc,
        `variable ${name} might not have been initialized`);
    }
  };

  /** 条件式：真のときと偽のときの状態 */
  function cond(e, da) {
    if (e.type === 'Literal' && e.jtype === 'boolean') return e.value ? { t: da, f: ALL } : { t: ALL, f: da };
    if (e.type === 'LogicalExpression') {
      const l = cond(e.left, da);
      if (e.operator === '&&') { const r = cond(e.right, l.t); return { t: r.t, f: inter(l.f, r.f) }; }
      const r = cond(e.right, l.f);
      return { t: inter(l.t, r.t), f: r.f };
    }
    if (e.type === 'UnaryExpression' && e.operator === '!') { const c = cond(e.argument, da); return { t: c.f, f: c.t }; }
    const d = expr(e, da);
    return { t: d, f: d };
  }

  function expr(e, da) {
    if (!e) return da;
    switch (e.type) {
      case 'Identifier': use(e.name, e.loc, da); return da;
      case 'Literal': case 'ThisExpression': case 'Super': return da;
      case 'LambdaExpression': {
        // ラムダ式の本体が使う外側の変数は、ラムダ式を書いた所で値が入っていること（台帳 XR-082）
        const own = new Set((e.params ?? []).map(p => p?.name ?? p?.id?.name));
        const walk = (n) => {
          if (!n || typeof n !== 'object') return;
          if (Array.isArray(n)) { n.forEach(walk); return; }
          if (n.type === 'VariableDeclarator') own.add(n.id.name);
          if (n.type === 'ForOfStatement') own.add(n.left.name);
          if (n.type === 'CatchClause' || n.param?.name) own.add(n.param?.name);
          if (n.type === 'LambdaExpression') for (const p of n.params ?? []) own.add(p?.name ?? p?.id?.name);
          if (n.type === 'Identifier') { if (!own.has(n.name)) use(n.name, n.loc, da); return; }
          for (const k of Object.keys(n)) {
            if (k === 'loc' || k === 'end' || k === 'range') continue;
            if (k === 'property' && n.type === 'MemberExpression' && !n.computed) continue;   // x.name の name は変数ではない
            if (k === 'callee' && n.type === 'CallExpression' && n.callee.type === 'Identifier') continue;   // f(…) の f はメソッド
            if (k === 'left' && n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'Identifier') continue;
            walk(n[k]);
          }
        };
        walk(e.body);
        return da;
      }
      case 'AssignmentExpression':
        if (e.left.type === 'Identifier') {
          if (e.operator !== '=') use(e.left.name, e.left.loc, da);
          return plus(expr(e.right, da), e.left.name);
        }
        return expr(e.right, expr(e.left, da));
      case 'UpdateExpression': return expr(e.argument, da);
      case 'LogicalExpression': { const c = cond(e, da); return inter(c.t, c.f); }
      case 'ConditionalExpression': { const c = cond(e.test, da); return inter(expr(e.consequent, c.t), expr(e.alternate, c.f)); }
      case 'CallExpression': {
        let d = e.callee.type === 'MemberExpression' ? expr(e.callee.object, da) : da;
        for (const a of e.arguments) d = expr(a, d);
        return d;
      }
      case 'MemberExpression': { const d = expr(e.object, da); return e.computed ? expr(e.property, d) : d; }
      case 'NewExpression': {
        const d = e.arguments.reduce((d1, a) => expr(a, d1), da);
        for (const [name, loc] of e.anonCaptures ?? []) use(name, loc, d);   // 匿名クラスが使う外側の変数（ADR-028）
        return d;
      }
      case 'NewArrayExpression': return expr(e.init, e.dims.reduce((d, a) => expr(a, d), da));
      case 'ArrayExpression': return e.elements.reduce((d, a) => expr(a, d), da);
      case 'BinaryExpression': return expr(e.right, expr(e.left, da));
      case 'UnaryExpression': return expr(e.argument, da);
      case 'CastExpression': return expr(e.argument, da);
      case 'InstanceofExpression': return expr(e.expression, da);
      case 'SequenceExpression': return e.expressions.reduce((d, a) => expr(a, d), da);
      case 'SwitchExpression': {
        // switch 式：各 case の中も調べる（そこで入る変数は数えない＝ゆるめではなく、きびしめにはしない）
        const d = expr(e.discriminant, da);
        for (const c of e.cases) block(c.consequent, d);
        return d;
      }
    }
    return da;
  }

  function block(list, da) {
    let d = da;
    list.forEach((st, i) => {
      if (i > 0 && !canComplete(list[i - 1])) {
        throw err('この文には実行が届きません（前の return・break・continue・throw のあとに書かれています）', st.loc, 'unreachable statement');
      }
      d = stmt(st, d);
    });
    return d;
  }

  function stmt(s, da) {
    const d = stmtInner(s, da);
    // ラベル: 文 の中の break ラベル; の後は、その文の後へ来る（そこで入りうる変数は入っているものとして扱う＝ゆるめ。ADR-027）
    if (!breaksToLabel(s) || da === ALL) return d;
    return d === ALL ? union(da, assignedNames(s)) : d;
  }

  function stmtInner(s, da) {
    if (!s) return da;
    switch (s.type) {
      case 'BlockStatement': return block(s.body, da);
      case 'VariableDeclaration': {
        let d = da;
        for (const decl of s.declarations) {
          if (decl.init) d = plus(expr(decl.init, d), decl.id.name);
          else {
            tracked.add(decl.id.name);
            if (d !== ALL) { d = new Set(d); d.delete(decl.id.name); }
          }
        }
        return d;
      }
      case 'ExpressionStatement': return expr(s.expression, da);
      case 'IfStatement': {
        const c = cond(s.test, da);
        return inter(stmt(s.consequent, c.t), s.alternate ? stmt(s.alternate, c.f) : c.f);
      }
      case 'WhileStatement': {
        const c = cond(s.test, da);
        stmt(s.body, c.t);
        if (isTrueLiteral(s.test)) return hasBreak(s.body, s.labels) ? union(da, assignedNames(s.body)) : ALL;
        return c.f;
      }
      case 'DoWhileStatement': {
        const b = stmt(s.body, da);
        const c = cond(s.test, b === ALL ? union(da, assignedNames(s.body)) : b);
        if (hasBreak(s.body, s.labels)) return union(inter(c.f, da), assignedNames(s.body));
        return c.f;
      }
      case 'ForStatement': {
        let d = s.init ? (s.init.type === 'VariableDeclaration' ? stmt(s.init, da) : expr(s.init, da)) : da;
        const c = s.test ? cond(s.test, d) : { t: d, f: ALL };
        const b = stmt(s.body, c.t);
        expr(s.update, b === ALL ? c.t : b);
        if (hasBreak(s.body, s.labels)) return union(inter(c.f, d), assignedNames(s.body));
        return c.f;
      }
      case 'ForOfStatement': { const d = expr(s.right, da); stmt(s.body, plus(d, s.left.name)); return d; }
      case 'SwitchStatement': {
        const d = expr(s.discriminant, da);
        for (const c of s.cases) block(c.consequent, d === ALL ? d : union(d, assignedNames(s.cases)));
        if (!s.cases.some(c => c.default)) return d;
        // default があれば、各 case から（break のない case は次の case へ続けて）入る変数の共通部分が入っている
        // return・throw だけで終わる case（default: throw …）からは switch の後へ来ないので、数えない（台帳 XR-082）
        let common = null;
        s.cases.forEach((c, i) => {
          const names = new Set();
          for (let j = i; j < s.cases.length; j++) {
            const body = s.cases[j].consequent;
            assignedNames(body, names);
            if (!body.every(canComplete)) {
              if (!hasBreak(body, s.labels)) return;
              break;
            }
            if (s.arrow) break;
          }
          common = common === null ? names : new Set([...common].filter(x => names.has(x)));
        });
        return common === null ? ALL : union(d, common);
      }
      case 'TryStatement': {
        let out = stmt(s.block, da);
        for (const h of s.handlers) out = inter(out, stmt(h.body, union(da, new Set([h.param.name]))));
        if (s.finalizer) {
          // finally はいつも実行されるので、そこで入る変数も入っている。finally が最後まで進めなければ、その先には来ない
          const f = stmt(s.finalizer, da);
          out = f === ALL ? ALL : union(out, assignedNames(s.finalizer));
        }
        return out;
      }
      case 'ReturnStatement': case 'ThrowStatement': case 'YieldStatement': expr(s.argument, da); return ALL;
      case 'BreakStatement': case 'ContinueStatement': return ALL;
      case 'SynchronizedStatement': return stmt(s.body, expr(s.object, da));   // ADR-023
    }
    return da;
  }

  stmt(body, new Set(params));
  checkBlankFinals(body);
}

/**
 * 初期化子のない final のローカル変数（final int u;）に、値を 2 回入れていないかを調べる（JLS 16 章の「確実に未代入」の簡略版。台帳 XR-082）。
 * 状態は「もう値が入っているかもしれない変数の集合」。DEAD は「ここには来ない」（return・break のあと）で、合わせるときは相手になる。
 * 誤ってエラーにしないことを優先する（try の中の break・ラムダ式の中は見ない）
 */
function checkBlankFinals(body) {
  const blank = new Set();   // 初期化子のない final の変数の名前
  const DEAD = null;
  const join = (a, b) => (a === DEAD ? b : b === DEAD ? a : new Set([...a, ...b]));
  const frames = [];   // break・continue の行き先（ループ・switch・ラベルの付いた文）

  const assign = (name, loc, pa) => {
    if (pa === DEAD || !blank.has(name)) return pa;
    if (pa.has(name)) {
      throw err(`final の変数 ${name} には、もう値が入っているかもしれません（final の変数に値を入れられるのは 1 回だけです）`, loc, `variable ${name} might already have been assigned`);
    }
    return new Set([...pa, name]);
  };
  /** 文の中で、名前 name に値を入れている最初の所 { loc, nested }。nested は、内側のループの中にあるか */
  const firstAssign = (n, name, nested = false, root = n) => {
    if (!n || typeof n !== 'object') return null;
    if (Array.isArray(n)) { for (const x of n) { const r = firstAssign(x, name, nested, root); if (r) return r; } return null; }
    if (n.type === 'AssignmentExpression' && n.left.type === 'Identifier' && n.left.name === name) return { loc: n.left.loc, nested };
    if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier' && n.argument.name === name) return { loc: n.argument.loc, nested };
    const inLoop = nested || (n !== root && LOOP_TYPES.test(n.type));
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'end' || k === 'range') continue;
      const r = firstAssign(n[k], name, inLoop, root);
      if (r) return r;
    }
    return null;
  };
  /** ループの中で宣言した変数の名前（繰り返しのたびに新しい変数なので、ループの検査から外す） */
  const declared = (n, out = new Set()) => {
    if (!n || typeof n !== 'object') return out;
    if (Array.isArray(n)) { n.forEach(x => declared(x, out)); return out; }
    if (n.type === 'VariableDeclarator') out.add(n.id.name);
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'end' && k !== 'range') declared(n[k], out);
    return out;
  };
  /** 繰り返しで戻る所に、ループの中で値を入れた final の変数が残っていないか */
  const loopBack = (s, entry, back) => {
    if (back === DEAD) return;
    const inner = declared(s);
    for (const name of back) {
      if (entry.has(name) || !blank.has(name) || inner.has(name)) continue;
      // javac は、内側のループの中の代入（continue outer; で外のループに戻る形）を「もう入っているかもしれない」と知らせる
      const at = firstAssign(s, name);
      throw err(`final の変数 ${name} に、ループの中で値を入れています（繰り返すと 2 回入るので、final の変数には入れられません）`, at?.loc ?? s.loc,
        at?.nested ? `variable ${name} might already have been assigned` : `variable ${name} might be assigned in loop`);
    }
  };

  function expr(e, pa) {
    if (!e || typeof e !== 'object' || pa === DEAD) return pa;
    if (Array.isArray(e)) return e.reduce((d, x) => expr(x, d), pa);
    switch (e.type) {
      case 'LambdaExpression': return pa;
      case 'AssignmentExpression':
        if (e.left.type === 'Identifier') return assign(e.left.name, e.left.loc, expr(e.right, pa));
        return expr(e.right, expr(e.left, pa));
      case 'UpdateExpression':
        return e.argument.type === 'Identifier' ? assign(e.argument.name, e.argument.loc, pa) : expr(e.argument, pa);
      case 'ConditionalExpression': { const c = expr(e.test, pa); return join(expr(e.consequent, c), expr(e.alternate, c)); }
      case 'SwitchExpression': {
        const d = expr(e.discriminant, pa);
        return e.cases.reduce((out, c) => join(out, c.consequent.reduce((x, st) => stmt(st, x), d)), d);
      }
    }
    let d = pa;
    for (const k of Object.keys(e)) if (k !== 'loc' && k !== 'end' && k !== 'range') d = expr(e[k], d);
    return d;
  }

  function decl(s, pa) {
    let d = pa;
    for (const v of s.declarations) {
      if (v.init) d = expr(v.init, d);
      if (s.kind === 'const' && !v.init) {
        blank.add(v.id.name);
        if (d !== DEAD && d.has(v.id.name)) { d = new Set(d); d.delete(v.id.name); }   // 別のブロックの同じ名前の変数
      } else blank.delete(v.id.name);
    }
    return d;
  }

  function stmt(s, pa) {
    if (!s || pa === DEAD) return pa;
    const frame = { labels: (s.labels ?? []).map(l => l.name), loop: LOOP_TYPES.test(s.type), sw: s.type === 'SwitchStatement', breaks: DEAD, continues: DEAD };
    frames.push(frame);
    let out;
    try { out = inner(s, pa, frame); } finally { frames.pop(); }
    return join(out, frame.breaks);
  }

  function inner(s, pa, frame) {
    switch (s.type) {
      case 'BlockStatement': return s.body.reduce((d, x) => stmt(x, d), pa);
      case 'VariableDeclaration': return decl(s, pa);
      case 'ExpressionStatement': return expr(s.expression, pa);
      case 'IfStatement': { const c = expr(s.test, pa); return join(stmt(s.consequent, c), s.alternate ? stmt(s.alternate, c) : c); }
      case 'WhileStatement': {
        const c = expr(s.test, pa);
        loopBack(s, pa, join(stmt(s.body, c), frame.continues));
        return isTrueLiteral(s.test) ? DEAD : c;
      }
      case 'DoWhileStatement': {
        const c = expr(s.test, join(stmt(s.body, pa), frame.continues));
        if (isTrueLiteral(s.test)) { loopBack(s, pa, c); return DEAD; }
        if (!(s.test.type === 'Literal' && s.test.value === false)) loopBack(s, pa, c);   // while (false) は繰り返さない
        return c;
      }
      case 'ForStatement': {
        const d = !s.init ? pa : s.init.type === 'VariableDeclaration' ? decl(s.init, pa) : expr(s.init, pa);
        const c = s.test ? expr(s.test, d) : d;
        loopBack(s, d, expr(s.update, join(stmt(s.body, c), frame.continues)));
        return !s.test || isTrueLiteral(s.test) ? DEAD : c;
      }
      case 'ForOfStatement': {
        const d = expr(s.right, pa);
        blank.delete(s.left.name);
        loopBack(s, d, join(stmt(s.body, d), frame.continues));
        return d;
      }
      case 'SwitchStatement': {
        const d = expr(s.discriminant, pa);
        let cur = DEAD, out = DEAD;
        for (const c of s.cases) {
          cur = c.consequent.reduce((x, st) => stmt(st, x), s.arrow ? d : join(d, cur));   // break のない case は次の case へ続く
          if (s.arrow) out = join(out, cur);
        }
        if (!s.arrow) out = cur;
        return s.cases.some(c => c.default) || s.exhaustive ? out : join(out, d);
      }
      case 'TryStatement': {
        const names = (n) => new Set([...assignedNames(n)].filter(x => blank.has(x)));
        let out = stmt(s.block, pa);
        const inTry = names(s.block);   // try の途中で例外が起きたときは、入っているかもしれない
        for (const h of s.handlers) {
          blank.delete(h.param.name);
          out = join(out, stmt(h.body, join(pa, inTry)));
        }
        if (!s.finalizer) return out;
        const f = stmt(s.finalizer, join(join(pa, inTry), names(s.handlers)));
        return f === DEAD || out === DEAD ? DEAD : join(out, f);
      }
      case 'ReturnStatement': case 'ThrowStatement': expr(s.argument, pa); return DEAD;
      case 'YieldStatement': return expr(s.argument, pa);
      case 'BreakStatement': case 'ContinueStatement': {
        const loopOnly = s.type === 'ContinueStatement';
        const f = s.label ? frames.findLast(x => x.labels.includes(s.label)) : frames.findLast(x => x.loop || (!loopOnly && x.sw));
        if (f && loopOnly) f.continues = join(f.continues, pa);
        else if (f) f.breaks = join(f.breaks, pa);
        return DEAD;
      }
      case 'SynchronizedStatement': return stmt(s.body, expr(s.object, pa));
    }
    return pa;
  }

  stmt(body, new Set());
}

// ── 検査例外（JLS 11.2） ─────────────────────────────────────────────────────

/** 型が検査例外か（Exception の下で、RuntimeException の下でないもの。Throwable そのものも含む） */
function isCheckedException(t, classes) {
  const chain = [];
  for (let k = classes.get(t) ?? BUILTIN_CLASSES.get(t); k; k = k.superClass) chain.push(k.name);
  if (!chain.includes('Throwable')) return false;
  return !chain.includes('RuntimeException') && !chain.includes('Error');
}

// ── オーバーロードの選択（JLS 15.12.2 の簡略版） ───────────────────────────────

/**
 * 当てはまるメソッドの中から、いちばん特定的なもの（ほかのどれの引数にも渡せる引数の型を持つもの）を選ぶ。
 * 引数の型が分からないとき（null）は、候補の順の最初のものにする（評価器は実行時の値の型で選ぶ）
 */
function mostSpecific(ok, argTypes) {
  if (ok.length === 1 || argTypes.includes(null)) return ok[0];
  const moreSpecific = (m1, m2) => m1.paramTypes.every((p, i) => assignableType(p, m2.paramTypes[i]));
  return ok.find(m => ok.every(o => o === m || moreSpecific(m, o))) ?? ok[0];
}

/** 型 from を型 to に渡せるか（mostSpecific 用。値の式なしの代入の変換） */
let assignableType = () => true;

/** 式に静的な型の印を付ける（NullPointerException の詳しいメッセージで使う。ADR-006） */
function markType(n, key, t) {
  if (t) Object.defineProperty(n, key, { value: uncaptureDeep(t), enumerable: false, configurable: true });
}
/** 印の値（型の文字列・その配列・型引数の表）から、キャプチャを戻す（評価器・画面は CAP#n を知らない。ADR-026） */
function uncaptureDeep(t) {
  if (typeof t === 'string') return uncapture(t);
  if (Array.isArray(t)) return t.map(uncaptureDeep);
  if (t && typeof t === 'object' && Object.getPrototypeOf(t) === Object.prototype) return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, uncaptureDeep(v)]));
  return t;
}

/** javac のメッセージの、クラスの種類の書き方（constructor P in record P） */
const classWord = (cls) => (cls?.record ? 'record' : cls?.kind === 'interface' ? 'interface' : 'class');
/** javac の文面の、メソッドを書いたクラスの書き方（class Box<T>・interface Transformer<A,B>。ADR-025） */
const ownerOf = (cls) => `${classWord(cls)} ${selfType(cls.name, cls.typeParams)}`;

/** 呼び出しの式に、選んだメソッドの引数の型の並び（シグネチャ）を印として付ける。評価器はこれで同じメソッドを呼ぶ */
function markSignature(n, m) {
  Object.defineProperty(n, 'signature', { value: m.paramTypes.join(','), enumerable: false, configurable: true });
}

// ── 型の推論 ──────────────────────────────────────────────────────────────────

class Locals {
  /** @param {object} [lambda] このスコープがラムダ式の本体なら、そのノード（外側の変数を使うと「とらえる」） */
  /** @param {object} [cls] このスコープが匿名クラスのメソッドの一番外なら、そのクラス（クラスの境目。ADR-028） */
  constructor(parent = null, lambda = null, cls = null) { this.parent = parent; this.vars = new Map(); this.info = new Map(); this.lambda = lambda; this.cls = cls; }
  get(name) { return this.find(name)?.type; }
  /** 同じメソッドの中（ラムダ式の外側も）で宣言してあるか。匿名クラスの外側の変数とは、同じ名前を使ってよい */
  declared(name) { for (let s = this; s; s = s.parent) { if (s.vars.has(name)) return true; if (s.cls) return false; } return false; }
  /** 宣言したスコープと、間にあるラムダ式（内側から順） */
  find(name) {
    const lambdas = [];
    for (let s = this; s; s = s.parent) {
      if (s.vars.has(name)) return { scope: s, type: s.vars.get(name), lambdas };
      if (s.lambda) lambdas.push(s.lambda);
      // 匿名クラスのフィールドは、外側のローカル変数を隠す
      if (s.cls && (hasInstanceField(s.cls, name) || findStaticField(s.cls, name))) return null;
    }
    return null;
  }
  /** 変数の代入の数え（実質的に final か。ADR-010）。初期化子なしの宣言は noInit */
  infoOf(name) {
    if (!this.info.has(name)) this.info.set(name, { noInit: false, compound: 0, assigns: 0 });
    return this.info.get(name);
  }
}

/**
 * プログラム全体を検査する。誤りがあれば最初の 1 つを JavaCompileError として投げる。
 * @param {object} ast
 * @param {Map<string, import('./objects.js').JClass>} classes
 */
export function check(ast, classes) {
  assignableType = (from, to) => assignable(from, to, classes);
  captures = new Map();
  capCount = 0;
  anonTypes = new Map([...classes.values()].filter(c => c.anon).map(c => [c.name, c.anon.type]));
  /** javac の文面でのクラスの名前（匿名クラスは <anonymous Main$1>） */
  const shownName = (cls) => (cls.anon ? `<anonymous ${cls.name}>` : cls.name);
  /** 戻り値の型 t のメソッドが、戻り値の型 want のメソッドの実装になるか */
  const returnFits = (t, want) => (want === 'void' || t === 'void' || isPrimitiveType(want) || isPrimitiveType(t) ? t === want : assignable(t, want, classes));
  /** 組み込みのインターフェースのメソッドの引数の型を、javac の文面と同じ型パラメータの名前（T・U）で書いたもの */
  const rawParams = (name, iface) => (builtinAbstracts(iface, ['T', 'U', 'R']).find(a => a.name === name)?.params ?? []).join(',');
  /** インターフェースのメソッドの実装には public が要る（書き忘れると、見える範囲が狭くなるので誤り。JLS 8.4.8.3） */
  function requirePublic(cls, m, sig, iface) {
    if (m.cls !== cls || !m.node?.modifiers || m.accessor || m.node.modifiers.includes('public') || cls.kind === 'interface') return;
    throw err(`${iface} の ${m.name}(…) を実装するメソッドには、public を付けます（インターフェースのメソッドは public です）`, m.node.loc,
      `${m.name}(${m.paramTypes.join(',')}) in ${shownName(cls)} cannot implement ${sig} in ${iface}`);
  }
  /** 上のクラス・インターフェースに、メソッド m が書き換えるメソッドがあるか（JLS 8.4.2・9.6.4.4。ADR-029） */
  function overridesSomething(cls, m) {
    if (cls.record && !m.paramTypes.length && cls.record.some(c => c.name === m.name)) return true;   // record の成分の読み出し
    const self = selfType(cls.name, cls.typeParams), own = m.paramTypes.join(',');
    // 引数の型は、そのまま同じか、上のメソッドの型引数・型パラメータを消した形と同じ
    const plain = (ts, tps) => ts.map(t => substType(t, tps.length ? erasureMap(tps) : null).replace(/<.*>/, '')).join(',');
    const fits = (ps, tps = []) => ps.join(',') === own || (ps.length === m.paramTypes.length && plain(ps, tps) === (m.typeParams?.length ? plain(m.paramTypes, m.typeParams) : own));
    for (const k of [...lookupOrder(cls), BUILTIN_CLASSES.get('Object')]) {
      if (k === cls) continue;
      if (!k.builtin) {
        const map = k.typeParams?.length ? classTypeMap(k.typeParams, superView(cls, k, self)) : null;
        if ((k.methods.get(m.name) ?? []).some(x => !x.static && !x.node?.modifiers?.includes('private') && fits(x.paramTypes.map(p => substType(p, map)), x.typeParams))) return true;
        continue;
      }
      const table = Object.hasOwn(OVERRIDABLE, k.name) ? OVERRIDABLE[k.name] : FUNCTIONAL_DEFAULTS[k.name];
      if (table && Object.hasOwn(table, m.name) && (typeof table[m.name] !== 'string' || k.name in FUNCTIONAL_DEFAULTS || table[m.name] === own)) return true;
      const args = superTypeArgs(cls, k.name, self);
      const abs = k.name === 'Comparable' ? [{ name: 'compareTo', params: [args?.[0] ?? 'Object'] }] : builtinAbstracts(k.name, args ?? []);
      if (abs.some(a => a.name === m.name && (args ? fits(a.params) : a.params.length === m.paramTypes.length))) return true;
    }
    return false;
  }
  /** @Override の付け間違い（ADR-029） */
  function checkOverrideMark(cls, m) {
    const at = m.node?.overrideLoc;
    if (!at) return;
    if (m.static) throw err('static メソッドには @Override を付けられません（static メソッドは書き換えられません）', at, 'static methods cannot be annotated with @Override');
    if (overridesSomething(cls, m)) return;
    throw err(`@Override が付いていますが、${m.name}(${m.paramTypes.join(', ')}) と同じ名前・同じ引数の型のメソッドが、上のクラスやインターフェースにありません（メソッド名のつづりと、引数の型を確かめてください）`,
      at, 'method does not override or implement a method from a supertype');
  }
  const notForOverride = (at) => err('@Override は、メソッドにだけ付けられます', at, 'annotation interface not applicable to this kind of declaration');
  /** 同じクラスの中の、同じ引数の型のメソッド・コンストラクタと、同じ名前のフィールドの二重の宣言（ADR-029） */
  function checkDuplicates(cls) {
    const where = `${cls.kind === 'enum' ? 'enum' : classWord(cls)} ${shownName(cls)}`;
    const seen = new Map(), fields = new Set();
    const members = cls.node?.body?.body ?? [];
    const all = [...cls.fields, ...cls.ctors, ...[...cls.methods.values()].flat()].filter(m => !m.accessor);
    all.sort((a, b) => members.indexOf(a.node) - members.indexOf(b.node));   // 書いた順（enum の定数は先頭）
    const checkField = (f) => {
      if (fields.has(f.name)) throw err(`フィールド ${f.name} は、同じクラスの中ですでに宣言されています（別の名前にします）`, (f.decl ?? f.node)?.loc ?? cls.node.loc, `variable ${f.name} is already defined in ${where}`);
      fields.add(f.name);
    };
    for (const m of all) {
      if (!m.paramTypes) { checkField(m); continue; }
      const sig = `${m.name}(${m.paramTypes.join(',')})`, key = `${m.kind} ${m.name}(${(m.erasedParamTypes ?? m.paramTypes).map(t => t.replace(/<.*>/, '')).join(',')})`;
      const old = seen.get(key);
      if (old === undefined) { seen.set(key, sig); continue; }
      const ctor = m.kind === 'constructor', what = ctor ? 'コンストラクタ' : 'メソッド';
      if (old === sig) throw err(`${what} ${sig} は、同じクラスの中ですでに宣言されています（名前か、引数の型を変えます。戻り値の型や引数の名前だけの違いは、区別されません）`, m.node.loc, `${ctor ? 'constructor' : 'method'} ${sig} is already defined in ${where}`);
      throw err(`${what} ${sig} と ${old} は、型引数を消すと同じ引数の型になるので、同じクラスに両方は書けません`, m.node.loc, `name clash: ${sig} and ${old} have the same erasure`);
    }
  }
  /**
   * 抽象クラスでないクラス・enum が、上のクラス・インターフェースの抽象メソッドをすべて実装しているか（ADR-008）。
   * Comparable<T> の compareTo は、引数 1 つの compareTo があればよい
   */
  function checkOverrides(cls) {
    if (cls.abstract || cls.kind === 'interface') return;
    // 書いてあるメソッド（params・ret は、書いたクラスの型を cls から見て置き換えたもの）。戻り値の型が合わなければ実装にならない（ADR-025）
    const self = selfType(cls.name, cls.typeParams);
    const ja = cls.anon ? `匿名クラス（new ${cls.anon.type}() { … }）` : `クラス ${cls.name}`, en = shownName(cls);
    const viewMap = (k) => (k.typeParams?.length ? classTypeMap(k.typeParams, superView(cls, k, self)) : null);
    const concrete = (name, params, ret = null) => lookupOrder(cls).some(k => (k.methods.get(name) ?? []).some(m => {
      if (!m.body || m.static) return false;
      const map = viewMap(k);
      const ps = m.paramTypes.map(p => substType(p, map));
      if (params === null ? ps.length !== 1 : ps.join(',') !== params) return false;
      return !ret || !m.returnType || ret === 'void' || assignable(substType(m.returnType, map), ret, classes);
    }));
    for (const k of lookupOrder(cls)) {
      if (k.builtin && k.name === 'Comparable' && !concrete('compareTo', superTypeArgs(cls, 'Comparable', self)?.[0] ?? null)) {
        throw err(`${ja} は Comparable を実装すると書いていますが、compareTo メソッドがありません`, cls.node.loc,
          `${en} is not abstract and does not override abstract method compareTo(${superTypeArgs(cls, 'Comparable', self)?.[0] ?? 'Object'}) in Comparable`);
      }
      // 組み込みのインターフェース：Comparator<T> の compare(a, b)・Runnable の run()・Iterator の next() など（ADR-010・ADR-028）
      if (k.builtin && k.name !== 'Comparable') {
        const own = superTypeArgs(cls, k.name, self);
        if (k.name === 'Runnable' && isSubtypeName(cls, 'Thread')) continue;   // Thread は run() を持つ（何もしない）ので、書かなくてよい
        for (const a of builtinAbstracts(k.name, own ?? [])) {
          // 型引数が分からない（組み込みのインターフェースから継いだ）ときは、引数の数だけを見る
          const m = lookupOrder(cls).flatMap(c => (c.methods.get(a.name) ?? []).map(x => ({ x, map: viewMap(c) })))
            .find(({ x, map }) => x.body && !x.static && x.paramTypes.length === a.params.length
              && (!own || (x.paramTypes.every((p, i) => substType(p, map) === a.params[i]) && returnFits(substType(x.returnType, map), a.ret))));
          if (!m) {
            throw err(`${ja} は ${k.name} を実装すると書いていますが、${a.name}(${a.params.join(', ')}) メソッドがありません（引数と戻り値の型も合わせます）`, cls.node.loc,
              `${en} is not abstract and does not override abstract method ${a.name}(${a.params.join(',')}) in ${k.name}`);
          }
          requirePublic(cls, m.x, `${a.name}(${rawParams(a.name, k.name)})`, k.name);
        }
      }
      const kmap = k.builtin ? null : viewMap(k);
      for (const m of [...k.methods.values()].flat()) {
        if (k.kind === 'interface' && !m.static) {
          const own = (cls.methods.get(m.name) ?? []).find(x => !x.static && x.paramTypes.join(',') === m.paramTypes.map(p => substType(p, kmap)).join(','));
          if (own) requirePublic(cls, own, `${m.name}(${m.paramTypes.join(',')})`, k.name);
        }
        if (m.body || m.static || concrete(m.name, m.paramTypes.map(p => substType(p, kmap)).join(','), m.returnType ? substType(m.returnType, kmap) : null)) continue;
        const ps = m.paramTypes.map(p => substType(p, kmap));
        throw err(`${ja} は、${k.kind === 'interface' ? 'インターフェース' : 'クラス'} ${k.name} の抽象メソッド ${m.name}(${ps.join(', ')}) を実装していません（abstract のクラスにするか、メソッドを書きます）`,
          cls.node.loc, `${en} is not abstract and does not override abstract method ${m.name}(${ps.join(',')}) in ${k.name}`);
      }
    }
  }

  /**
   * 型 t が、型パラメータの境界 bound（型引数は置き換え済み）を満たすか（ADR-015）。
   * Comparable<X> は、String・ラッパー型（X が同じ型）と、implements Comparable<X> と書いたクラス
   */
  function satisfiesBound(t, bound) {
    if (t === null) return true;
    // ワイルドカード（V<?>・V<? extends Number>・V<? super Integer>。台帳 XR-082）：? はいつでも書ける。
    // ? extends X は、X と境界のどちらかがもう一方に入るか、インターフェースが関わるとき。? super X は、X が境界に入るとき
    if (t === '?') return true;
    const wild = /^\?\s+(extends|super)\s+(.+)$/.exec(t);
    if (wild) {
      const x = wild[2];
      if (wild[1] === 'super') return satisfiesBound(x, bound);
      // 中身の分からない組み込みの型は、誤って止めないようインターフェースと同じに扱う（String・ラッパー型は final のクラス）
      const isIface = (y) => (classes.get(baseType(y)) ?? BUILTIN_CLASSES.get(baseType(y)))?.kind === 'interface'
        || !(classes.has(baseType(y)) || BUILTIN_CLASSES.has(baseType(y)) || y === 'String' || BOXES[y] || y === 'Number');
      return tvars.has(x) || satisfiesBound(x, bound) || assignable(bound, x, classes) || isIface(x) || isIface(bound);
    }
    if (tvars.has(t)) return assignable(t, bound, classes);
    if (baseType(bound) === 'Comparable') {
      const want = typeArgs(bound)[0];
      // Comparable<? super T> も（ADR-026）
      const ok = (x) => !want || argContained(x, want, classes);
      if (t === 'String' || BOXES[t] || isBigType(t, classes)) return ok(t);
      if (isTimeType(t, classes)) return TIME_COMPARABLE[t] !== undefined && ok(TIME_COMPARABLE[t]);
      const cls = classes.get(baseType(t));
      for (const k of cls ? lookupOrder(cls) : []) {
        const i = (k.node?.interfaces ?? []).find(x => baseType(x) === 'Comparable');
        if (i) return typeArgs(i).length === 0 || ok(typeArgs(i)[0]);
      }
      return false;
    }
    return assignable(t, bound, classes);
  }

  /**
   * 型パラメータ vars（名前の集合）を含む型 p と、渡した値の型 a を照らし合わせ、型パラメータに当てはまる型を集める（推論。ADR-015）。
   * 照らし合わせる形は T・T[]・List<T> などの型引数（入れ子も）。プリミティブ型の値は包んだ型（int → Integer）。
   * T[] に int[] を渡したときは、プリミティブ型の int をそのまま集める（あとでエラーにする）
   */
  function unify(p, a, vars, found) {
    if (!p || a === null || a === undefined || a === '<lambda>' || a === 'null') return;
    // List<? extends T> に List<Integer> を渡したら T は Integer（ADR-026）。渡した側のワイルドカードは境界で照らす
    const pw = wildOf(p);
    if (pw) { if (!pw.bound) return; p = pw.bound; }
    const aw = wildOf(a);
    if (aw) { if (!aw.bound) return; a = aw.bound; }
    if (isCap(a) && !vars.has(p)) a = captures.get(a).upper;
    if (vars.has(p)) { (found[p] ??= []).push(isPrimitiveType(a) ? boxType(a) : a); return; }
    if (isArrayType(p)) {
      if (!isArrayType(a)) return;
      const pe = elemTypeOf(p), ae = elemTypeOf(a);
      if (vars.has(pe) && isPrimitiveType(ae)) { (found[pe] ??= []).push(`prim:${ae}`); return; }
      unify(pe, ae, vars, found);
      return;
    }
    // 自作のクラスの値（Len）は、照らし合わせる型（Transformer<A, B>）として見る（Transformer<String, Integer>。ADR-025）
    const acls = classes.get(baseType(a)), pcls = classes.get(baseType(p));
    if (acls && pcls && acls !== pcls) a = superView(acls, pcls, a);
    const pa = typeArgs(p), aa = typeArgs(a);
    if (pa.length && pa.length === aa.length) pa.forEach((x, i) => unify(x, aa[i], vars, found));
  }

  /**
   * 集めた型から、型パラメータの型を 1 つに決める。決まらなければ { error }。
   * 2 つ以上の型が集まったら、ほかのすべてを入れられる型（Dog と Animal なら Animal）。なければ Object（本物は共通の上の型）
   * @returns {{ type: string|null, lub?: boolean, error?: string, prim?: string }}
   */
  function resolveVar(cands) {
    if (!cands?.length) return { type: null };
    const prim = cands.find(c => c.startsWith('prim:'));
    if (prim) return { type: null, prim: prim.slice(5) };
    const uniq = [...new Set(cands)];
    if (uniq.length === 1) return { type: uniq[0] };
    const top = uniq.find(c => uniq.every(o => assignable(o, c, classes)));
    return top ? { type: top } : { type: 'Object', lub: true, distinct: uniq };
  }

  /**
   * 呼ぶメソッド m の型を、受け手の型 recv（Box<String>）と呼び出しの型引数で置き換える（ADR-015）。
   * 総称メソッドは、明示の型引数（Main.<Integer>max）か、渡した値の型から型パラメータを決める。
   * @returns {{ m, paramTypes: string[], returnType: string|null, map: object|null, error?: () => Error }}
   */
  /**
   * 引数の式 a（型 t）を、型 p として渡せるか。List.of(1, 2)・Arrays.asList(1, 2)・総称メソッドの呼び出しは、要素の型が p に
   * 合わせて決まる（List<Number> の引数に List.of(1, 2)。JLS 15.12・18.5。ADR-032）
   */
  function polyFits(a, t, p) {
    if (a?.type !== 'CallExpression' || !t || !p || !typeArgs(p).length || typeArgs(p).some(x => x.includes('?'))) return false;
    if (a.refine) return !a.typeArguments && assignable(t.replace(/<.*>/, ''), p.replace(/<.*>/, ''), classes) && a.refine(p, true);
    const lib = a.callee.type === 'MemberExpression' && /^(List\.of|Set\.of|Arrays\.asList)$/.test(`${a.callee.object.name}.${a.callee.property.name}`);
    return lib && typeArgs(t).length === 1 && typeArgs(p).length === 1 && !classes.has(baseType(t)) && assignable(baseType(t), baseType(p), classes)
      && !isPrimitiveType(elemOfArray(typeArgs(t)[0])) && (typeArgs(t)[0] === typeArgs(p)[0] || a.arguments.every(x => polyElem(x, typeArgs(p)[0])));
  }
  const elemOfArray = (t) => t.replace(/(\[\])+$/, '');
  /** List.of(…) に並べた 1 つの式を、要素の型 e として入れられるか（調べたときの型は、ノードに残した argType） */
  function polyElem(x, e) {
    if (isFn(x)) return fiDescriptor(e, classes) !== null;
    const t = x.argType ?? null;
    return isArrayType(t ?? '') && x.soleArg ? assignable(elemTypeOf(t), e, classes) : assignable(t && isPrimitiveType(t) ? boxType(t) : t, e, classes) || polyFits(x, t, e);
  }
  /** 型 t を、上の型 base として見た型（自作の class Bag implements Iterable<String> を Iterable<String> と見る） */
  function viewAs(t, base) {
    const cls = classes.get(baseType(t));
    if (!cls || baseType(t) === base) return t;
    const a = superTypeArgs(cls, base, t);
    return a?.length ? `${base}<${a.join(',')}>` : t;
  }
  function instMethod(m, recv, n, argTypes, owner, target = n.inferTarget ?? null) {
    const mtps = m.typeParams ?? [];
    const own = new Set(mtps.map(tp => tp.name));
    // 受け手の型を、メソッドを書いたクラスとして見る（IntBox の get() は Box<Integer> の get()。ADR-025）
    const recvCls = recv ? classes.get(baseType(recv)) : null;
    const asOwner = recv && recvCls && m.cls && recvCls !== m.cls ? superView(recvCls, m.cls, recv) : recv;
    const cmap0 = !m.static && m.cls?.typeParams?.length ? classTypeMap(m.cls.typeParams, asOwner ?? selfType(m.cls.name, m.cls.typeParams)) : null;
    const cmap = cmap0 && Object.fromEntries(Object.entries(cmap0).filter(([k]) => !own.has(k)));
    const ps0 = m.paramTypes.map(p => substType(p, cmap));
    const ret0 = m.returnType ? substType(m.returnType, cmap) : m.returnType;
    if (!mtps.length) return { m, paramTypes: ps0, returnType: ret0, map: null };
    const where = `method ${m.name} in ${m.cls ? ownerOf(m.cls) : `class ${owner}`}`;
    const fail = (ja) => ({ m, paramTypes: ps0, returnType: null, map: null, error: () => err(ja, n.loc, `${where} cannot be applied to given types;`) });
    const map = {};
    const unresolved = new Set();   // 引数から決まらなかった型パラメータ（ラムダ式の本体の型で決めうる）
    let unknownRet = false, targetError = null;
    if (n.typeArguments) {
      if (n.typeArguments.length !== mtps.length) return fail(`メソッド ${m.name} の型引数は ${mtps.length} 個です（${n.typeArguments.length} 個書いています）`);
      mtps.forEach((tp, i) => { map[tp.name] = n.typeArguments[i]; });
    } else {
      const found = {};
      ps0.forEach((p, i) => unify(p, argTypes[i], own, found));
      const t = fromTarget(ret0, target, own, mtps, cmap);
      const wanted = {};   // 引数からも決まるが、代入先がもっと広い型を求めるもの（List<Object> xs = mk(1) の T は Object）
      targetError = t.error;
      // 渡した値から決まった型の境界から、ほかの型パラメータを決める（<E, T extends Collection<E>> の E。JLS 18.1.3。ADR-033）
      for (const tp of mtps) {
        const got = tp.bound && resolveVar(found[tp.name]);
        if (!got?.type || got.lub || got.prim) continue;
        const more = {};
        unify(substType(tp.bound, cmap), viewAs(got.type, baseType(tp.bound)), own, more);
        for (const [k, v] of Object.entries(more)) found[k] ??= v;
      }
      for (const tp of mtps) {
        const w = t.types[tp.name];
        if (w && !found[tp.name]) found[tp.name] = [w];
        else if (w && t.exact && !found[tp.name].some(c => c.startsWith('prim:'))) wanted[tp.name] = w;
      }
      for (const tp of mtps) {
        const r = resolveVar(found[tp.name]);
        if (r.prim) {
          return fail(`メソッド ${m.name} の型パラメータ ${tp.name} に、プリミティブ型の ${r.prim} は使えません（${r.prim}[] ではなく ${boxType(r.prim)}[] を渡します）`);
        }
        if (r.lub && tp.bound) {
          return fail(`メソッド ${m.name} の型パラメータ ${tp.name} が 1 つに決まりません（${r.distinct.join(' と ')}。${tp.name} は ${tp.bound} の条件を満たす 1 つの型です）`);
        }
        // 決まらないもの（引数に出てこない型パラメータ）は、境界の型か Object として見せ、戻り値の型は調べない
        if (r.type === null || r.lub) unknownRet = true;
        if (r.type === null) unresolved.add(tp.name);
        map[tp.name] = r.type ?? erasureOf(tp);
      }
      if (Object.keys(wanted).length) {
        const wider = { ...map, ...wanted };
        const ok = ps0.every((p, i) => assignable(argTypes[i], substType(p, wider), classes) || polyFits(n.arguments[i], argTypes[i], substType(p, wider)))
          && mtps.every(tp => !tp.bound || satisfiesBound(wider[tp.name], substType(substType(tp.bound, cmap), wider)));
        if (ok) { Object.assign(map, wanted); unknownRet = mtps.some(tp => unresolved.has(tp.name)); }
        else {
          const [k] = Object.keys(wanted).filter(x => wanted[x] !== map[x]);
          if (k) targetError ??= ps0.includes(k) ? `inference variable ${k} has incompatible bounds` : `inference variable ${k} has incompatible equality constraints ${wanted[k]},${map[k]}`;
        }
      }
    }
    for (const tp of mtps) {
      if (unresolved.has(tp.name)) continue;   // 決まらなかったものは、条件も調べない
      if (isPrimitiveType(map[tp.name])) return fail(`型引数にはプリミティブ型（${map[tp.name]}）は使えません（${boxType(map[tp.name])} を使います）`);
      if (tp.bound && !satisfiesBound(map[tp.name], substType(substType(tp.bound, cmap), map))) {
        return fail(`メソッド ${m.name} の型パラメータ ${tp.name} は、${tp.bound} の条件を満たす型でなければなりません（${map[tp.name]} は満たしません）`);
      }
    }
    const ret = ret0 ? substType(ret0, map) : ret0;
    // T をそのまま返すメソッドの結果が、代入先に入らない（Integer d = or("a", "b");）
    if (target && own.has(ret0) && !n.typeArguments && !unresolved.has(ret0) && !assignable(ret, target, classes)) targetError ??= `inference variable ${ret0} has incompatible bounds`;
    return { m, paramTypes: ps0.map(p => substType(p, map)), returnType: unknownRet && ret0 !== ret ? null : ret, map, ps0, ret0, unresolved, targetError };
  }

  /**
   * 総称メソッドの戻り値の型 ret を、代入先の型 target に合わせて、型パラメータの型を求める（JLS 18.5.2。ADR-032）。
   * exact は、型引数が同じでなければ入らない形（List<T> を List<Object> へ）。error は、どう決めても入らないときの javac の文面
   * @returns {{ types: Record<string, string>, exact: boolean, error: string|null }}
   */
  function fromTarget(ret, target, vars, tps, cmap) {
    const none = { types: {}, exact: false, error: null };
    if (!ret || !target || target === 'null') return none;
    const bare = vars.has(ret);
    let view = ret;
    if (!bare && !isArrayType(ret)) {
      if (!typeArgs(ret).some(a => [...vars].some(v => new RegExp(`(^|\\W)${v}(\\W|$)`).test(a)))) return none;
      const raw = (t) => t.replace(/<.*>/, '');
      if (!assignable(raw(ret), raw(target), classes)) {
        return { ...none, error: `no instance(s) of type variable(s) ${tps.map(tp => tp.name).join(',')} exist so that ${ret} conforms to ${target}` };
      }
      // 自作のクラスは、代入先のクラスとして見る（IntBox<T> を Box<Integer> へ）
      const cls = classes.get(baseType(ret)), tb = baseType(target);
      if (cls && cls.name !== tb) {
        const a = superTypeArgs(cls, tb, ret);
        if (!a?.length) return none;
        view = `${tb}<${a.join(',')}>`;
        const uses = a.some(x => [...vars].some(v => new RegExp(`(^|\\W)${v}(\\W|$)`).test(x)));
        if (!uses && !assignable(view, target, classes)) {
          return { ...none, error: `no instance(s) of type variable(s) ${tps.map(tp => tp.name).join(',')} exist so that ${ret} conforms to ${target}` };
        }
      }
    }
    const found = {}, types = {};
    unify(view, target, vars, found);
    for (const tp of tps) {
      const r = resolveVar(found[tp.name]);
      if (!r.type || r.lub || r.prim) continue;
      if (tp.bound && !satisfiesBound(r.type, substType(substType(tp.bound, cmap), { [tp.name]: r.type }))) {
        // T をそのまま返すなら、T は代入先より狭い型でよい（Object o = least();）
        if (!bare) return { ...none, error: `inference variable ${tp.name} has incompatible bounds` };
        continue;
      }
      types[tp.name] = r.type;
    }
    return { types, exact: !bare && !typeArgs(target).some(a => a.includes('?')), error: null };
  }

  /**
   * 引数から決まらなかった型パラメータを、渡したラムダ式・メソッド参照の本体の型から決める（b.map(t -> t.length()) の R は Integer。ADR-015）。
   * ラムダ式の入れる先の型は、決まっていない型パラメータを「分からない」（_）にして調べさせ、調べたあとに戻り値の型を求める関数を返す。
   * 当てはまらなければ null
   */
  function inferFromLambdas(n, im, fnTargets) {
    const pend = im.unresolved;
    if (!pend?.size || !n.arguments.some(isFn)) return null;
    const known = Object.fromEntries(Object.entries(im.map).filter(([k]) => !pend.has(k)));
    const blank = { ...known, ...Object.fromEntries([...pend].map(k => [k, '_'])) };
    im.ps0.forEach((p, i) => {
      if (!isFn(n.arguments[i])) return;
      const tp = (im.m.typeParams ?? []).find(x => x.name === p && pend.has(p));
      fnTargets[i] = substType(tp?.bound ?? p, blank);   // <T extends Runnable> void f(T r) に渡すラムダ式は Runnable（ADR-033）
    });
    return () => {
      const found = {};
      im.ps0.forEach((p, i) => {
        const fd = isFn(n.arguments[i]) ? fiDescriptor(substType(p, known), classes) : null;
        const bt = bodyTypeOf(n.arguments[i]);
        if (fd?.ret && bt && bt !== 'void') unify(fd.ret, bt, pend, found);
      });
      const map = { ...im.map };
      let unknown = false;
      for (const k of pend) {
        const r = resolveVar(found[k]);
        if (r.type && !r.lub) map[k] = r.type; else unknown = true;
      }
      markType(n, 'typeArgMap', map);
      return unknown || !im.ret0 ? im.returnType : substType(im.ret0, map);
    };
  }

  /** new ArrayList<>() の <> を、代入先の型（List<Integer>・Map<String,Integer>）から決める（要素の型の印に使う） */
  function inferDiamond(init, target0) {
    // 総称メソッドの呼び出し：引数から決まらない型パラメータを、代入先の型から決める（Comparator<String> c = rev();。ADR-032）
    if (init?.type === 'ConditionalExpression') {
      for (const x of [init.consequent, init.alternate]) if (x?.type === 'CallExpression') inferDiamond(x, target0);
      return true;
    }
    if (init?.type === 'CallExpression') {
      if (!target0 || target0 === 'var' || target0 === 'void') return true;
      markType(init, 'inferTarget', target0);
      return init.refine ? init.refine(target0) : true;   // 引数の式は、調べた後で入れる先が決まる
    }
    const target = dewild(target0);   // new ArrayList<>() を List<? super Integer> に入れるなら ArrayList<Integer>（ADR-026）
    // 匿名クラスは、代入先が同じ型のときだけ（ほかは、書いたメソッドの型から決める。ADR-028）
    if (init?.anonymous && target && (baseType(target) !== init.callee.name || typeArgs(target).includes('_'))) return;
    if (init?.type === 'NewExpression' && init.genericType?.endsWith('<>') && target && typeArgs(target).length) {
      markType(init, 'elemType', typeArgs(target)[0]);
      markType(init, 'typeArgs', typeArgs(target));
    }
  }

  /**
   * new ArrayList<>(コレクション)・new HashMap<>(マップ) の <> を、代入先の型がないとき（メソッドの受け手・var）に、
   * 引数の型から決める（本物の推論と同じ。new ArrayList<>(List.of(1, 2)).get(0) は Integer）。決めたら型を返す
   */
  function diamondFromArg(n, argTypes0, isMap) {
    const argTypes = argTypes0.map(boundView);
    if (!n.genericType?.endsWith('<>') || n.typeArgs?.length) return null;
    const a = argTypes[0], ta = typeArgs(a ?? '');
    if (!ta.length || !COLL_SUPER[baseType(a)] || (ENTRY_TYPES.has(baseType(a)) || baseType(a) === 'Iterator') || isMap !== MAP_TYPES.has(baseType(a))) return null;
    const args = isMap ? ta : [ta[0]];
    markType(n, 'elemType', args[0]);
    markType(n, 'typeArgs', args);
    return `${n.callee.name}<${args.join(',')}>`;
  }

  /** final のローカル変数の名前（メソッドごとに作り直す） */
  /** ラムダ式がとらえた外側の変数（{ scope, name, loc }）。メソッドの最後に、実質的に final かを調べる（ADR-010） */
  let captured = [];
  const effectivelyFinal = (inner) => `local variables referenced from ${inner ? 'an inner class' : 'a lambda expression'} must be final or effectively final`;
  function checkCaptured() {
    for (const c of captured) {
      const i = c.scope.infoOf(c.name);
      // 初期化子つきの宣言は一度も入れ直さないこと。初期化子なしは += や ++ を使わないこと（何度かの = はゆるめに通す）
      if ((i.noInit ? i.compound > 0 : i.assigns + i.compound > 0)) {
        throw err(`${c.inner ? '匿名クラス・メソッドの中のクラス' : 'ラムダ式'}の中で使う外側の変数 ${c.name} は、値を入れ直してはいけません（final か、入れ直さない変数だけを使えます）`, c.loc, effectivelyFinal(c.inner));
      }
    }
  }
  const imported = importedUtil(ast.imports);
  // import なしの SimpleEntry（AbstractMap の中のクラス）。ほかの所で AbstractMap.SimpleEntry と書いていても、名前だけでは使えない（ADR-039）
  for (const b of ast.bareNested ?? []) {
    if (classes.has(b.name)) continue;
    throw err(`${b.name} を使うには、${NESTED_JDK[b.name]}.${b.name} と書くか、ファイルの先頭に import java.util.${NESTED_JDK[b.name]}.${b.name}; を書きます`, b.loc, 'cannot find symbol');
  }
  // import static java.lang.Math.max;（ADR-035）：Java にない名前は、import の行で誤りにする
  for (const s of ast.staticImports ?? []) {
    if (hasMethod(s.owner, '') === null) {
      const known = missingClass(s.owner, ast.imports);
      throw err(known?.[0] ?? `import static の ${s.owner} が見つかりません（つづりを確かめてください。まだ対応していないだけかもしれません）`, s.loc, known?.[1] ?? 'cannot find symbol');
    }
    if (s.name !== '*' && !hasMethod(s.owner, s.name) && !hasField(s.owner, s.name)) throw err(`${s.owner} に ${s.name} はありません（つづりを確かめてください）`, s.loc, 'cannot find symbol');
  }
  /** import static した名前 name を持つクラス（名前を書いた import が、* より先）。なければ null。has は hasMethod・hasField */
  const staticImport = (name, has) => {
    const at = (ast.staticImports ?? []).filter(s => (s.name === name || s.name === '*') && has(s.owner, name));
    return (at.find(s => s.name === name) ?? at[0])?.owner ?? null;
  };
  /** 名前だけの式 n（max・PI）を、クラスのメンバー（Math.max・Math.PI）の形にする。owner が null なら this のメンバー */
  const asStaticMember = (n, owner) => {
    const part = (name) => ({ type: 'Identifier', name, loc: n.loc, end: n.end, range: n.range });
    n.object = owner ? part(owner) : { type: 'ThisExpression', loc: n.loc, end: n.end, range: n.range };
    n.property = part(n.name);
    n.computed = false;
    n.type = 'MemberExpression';
    delete n.name;
  };
  const needImport = (name, loc) => {
    const pkg = JAVA_UTIL.has(name) ? 'java.util' : JAVA_MATH.has(name) ? 'java.math' : Object.hasOwn(JAVA_TIME, name) ? JAVA_TIME[name] : JAVA_IO.has(name) ? 'java.io' : FUNCTION_PKG.has(name) ? 'java.util.function' : STREAM_PKG.has(name) ? 'java.util.stream'
      : JAVA_ATOMIC.has(name) ? 'java.util.concurrent.atomic' : JAVA_CONCURRENT.has(name) ? 'java.util.concurrent'
      : JAVA_LOCKS.has(name) ? 'java.util.concurrent.locks' : null;
    if (pkg && !classes.has(name) && !imported.has(name)) {
      throw err(`${name} を使うには、ファイルの先頭に import ${pkg}.${name}; を書きます`, loc, 'cannot find symbol');
    }
  };
  /** メソッド（static なら、クラスの型パラメータを除く）で使える型パラメータの表を置く（ADR-015） */
  const setTvars = (cls, isStatic, mtps = []) => {
    // 匿名クラスの中では、囲むメソッド・クラスの型パラメータがそのまま見える（ADR-028）
    classTvarNames = new Set((cls.typeParams ?? []).map(tp => tp.name));
    tvars = new Map([...(cls.inner ? cls.anonTvars : []), ...[...(isStatic ? [] : cls.typeParams ?? []), ...mtps].map(tp => [tp.name, tp.bound])]);
  };
  const siteLocalsOf = new Map();   // メソッドの中の record・enum・interface → 宣言を書いた所から見える変数（使えないと知らせるため。ADR-036）
  const inInit = new Set();   // 調べている途中の new ArrayList<>() {{ … }}
  // new ArrayList<>() {{ add(1); }}（ADR-036）：本体が初期化ブロックだけなら、ふつうの new で物を作り、その物を this にしてブロックを実行する。
  // 中身の型・引数の検査は new ArrayList<>() と同じにするので、匿名クラスの印を外し、本体の名前（Main$1）は initBlocks に残す
  for (const cls of classes.values()) {
    const site = cls.anon && cls.node.site, base = site && site.callee.name;
    if (!base || classes.has(base) || !(base === 'ArrayList' || QUEUE_CLASSES.has(base) || ((MAP_TYPES.has(base) || SET_TYPES.has(base)) && !/^(Map|Set|Collection)$/.test(base)))) continue;
    const members = cls.node.body.body;
    if (!members.every(m => m.type === 'InitializerBlock' && !m.static)) continue;
    delete site.anonymous;
    site.initBlocks = cls.name;
  }
  for (const cls of classes.values()) if (!cls.inner && !cls.local) checkDuplicates(cls);   // javac と同じく、本体を調べるより先
  for (const cls of classes.values()) if (!cls.inner && !cls.local) checkClass(cls);   // 匿名クラスは new の式、メソッドの中のクラスは宣言の文を調べるときに（外側の変数が要る。ADR-028・036）

  /** 名前のあるクラスを調べる。outer は、メソッドの中のクラスなら、宣言を書いた所の { locals, ctx } */
  function checkClass(cls, outer = null, siteLocals = null) {
    if (siteLocals) siteLocalsOf.set(cls, siteLocals);
    // implements Closeable・Iterator・Comparator は import が要る（ADR-020・ADR-021）
    for (const t of cls.node?.interfaces ?? []) {
      const b = baseType(t);
      if ((JAVA_IO.has(b) || JAVA_UTIL.has(b) || JAVA_CONCURRENT.has(b) || FUNCTION_PKG.has(b)) && !classes.has(b)) needImport(b, cls.node.loc);
    }
    if (cls.node?.overrideLoc) throw notForOverride(cls.node.overrideLoc);
    checkFields(cls, outer);
    setTvars(cls, false);
    for (const tp of cls.typeParams ?? []) if (tp.bound) knownType(tp.bound, cls.node.loc);
    checkOverrides(cls);
    for (const m of [...cls.ctors, ...[...cls.methods.values()].flat()]) checkMethod(cls, m, outer);
  }

  /** フィールドの初期化子を調べる。outer は、匿名クラスなら new を書いた所の { locals, ctx }（ADR-028） */
  function checkFields(cls, outer = null, thisType = null) {
    const fieldCtx = { cls, ...(thisType ? { thisType } : {}), isStatic: false, method: null, ...(outer ? { outerCtx: outer.ctx, handled: outer.ctx.handled } : {}) };
    for (const f of cls.fields) {
      // record に書けるフィールドは static だけ（成分のほかにインスタンスのフィールドは持てない。ADR-020）
      if (cls.record && !f.static && !f.node?.recordComponent) {
        throw err(`record には、成分のほかにインスタンスのフィールドは書けません（static のフィールドか、record の成分にします）`, f.node.loc, 'field declaration must be static');
      }
      if (f.node?.overrideLoc) throw notForOverride(f.node.overrideLoc);
      setTvars(cls, f.static);
      knownType(f.type, (f.decl ?? f.node)?.loc ?? cls.node.loc);
      if (!f.init) continue;
      if (!outer) captured = [];
      inferDiamond(f.init, f.type);
      const t = exprT(f.init, f.type, outer ? new Locals(outer.locals, captureMark(cls, cls), cls) : new Locals(), { ...fieldCtx, isStatic: f.static });
      if (!assignable(t, f.type, classes, f.init)) throw incompatible(t, f.type, f.init.loc);
      markUnbox(f.init, t, f.type);
      if (!outer) checkCaptured();
    }
    // 初期化ブロック（ADR-035）
    for (const b of cls.node?.body.body.filter(m => m.type === 'InitializerBlock') ?? []) {
      setTvars(cls, b.static);
      if (!outer) captured = [];
      stmt(b.body, outer ? new Locals(outer.locals, captureMark(cls, cls), cls) : new Locals(), { handled: [], ...fieldCtx, isStatic: b.static, initializer: true });
      if (!outer) checkCaptured();
      checkLabels(b.body);
      checkFlow(b.body, []);
      if (!canComplete(b.body)) throw err('初期化ブロックは、最後まで進める形にします（いつも例外を投げる・終わらないループは書けません）', b.loc, 'initializer must be able to complete normally');
    }
  }

  /** メソッド・コンストラクタを調べる。outer は checkFields と同じ */
  function checkMethod(cls, m, outer = null) {
    if (m.accessor) return;   // record の成分の読み出し（作ったメソッド。ADR-020）
    setTvars(cls, m.static, m.typeParams);
    for (const tp of m.typeParams ?? []) if (tp.bound) knownType(tp.bound, m.node.loc);
    m.paramTypes.forEach((t, i) => knownType(t, m.node.value.params[i]?.loc ?? m.node.loc));
    if (m.returnType && m.returnType !== 'void') knownType(m.returnType, m.node.loc);
    if (m.kind === 'constructor' && m.node?.overrideLoc) throw notForOverride(m.node.overrideLoc);
    checkOverrideMark(cls, m);
    if (!m.body) return;   // 抽象メソッド（本体なし）
    const locals = outer ? new Locals(outer.locals, captureMark(cls, m), cls) : new Locals();
    m.params.forEach((p, i) => locals.vars.set(p, m.paramTypes[i]));
    (m.node?.value?.params ?? []).forEach(p => { if (p.final) locals.infoOf(p.name).final = 'param'; });
    // handled：いま捕まえられる例外の型（外側の try の catch と、メソッドの throws）。内側の try で積む
    const ctx = { cls, isStatic: m.static, method: m, handled: [...(m.throws ?? [])], ...(outer ? { outerCtx: outer.ctx } : {}) };
    if (!outer) captured = [];
    stmt(m.body, locals, ctx);
    if (!outer) checkCaptured();   // 匿名クラスの中の分は、囲むメソッドの最後にまとめて調べる
    checkLabels(m.body);
    checkFlow(m.body, m.params);
    if (m.returnType && m.returnType !== 'void' && canComplete(m.body)) {
      throw err(`メソッド ${m.name} の最後まで進むと、値を返さずに終わってしまいます（return で ${m.returnType} の値を返します）`,
        m.node.bodyEnd, 'missing return statement');
    }
  }

  // ── 匿名クラス（ADR-028） ──

  /** 匿名クラスのメソッド（か、フィールドの初期化子）が使う外側のローカル変数の名前を集める印。holder.captures と、クラス全体の cls.captures に足す */
  function captureMark(cls, holder) {
    holder.ownCaptures ??= new Set();
    return { anonymous: true, captures: { add: (name, loc) => { holder.ownCaptures.add(name); if (!cls.captures.has(name)) cls.captures.set(name, loc); } } };
  }

  /** 名前を探すクラスの列：自分のクラス、囲むクラス…（内側から順）。isStatic なら、そのクラスのインスタンス（this）はない */
  function enclosing(ctx) {
    const out = [ctx];
    for (;;) {
      const last = out[out.length - 1];
      const o = last.outerCtx ? null : outerClassOf(last.cls, classes);
      if (last.outerCtx) out.push(last.outerCtx);
      else if (o) out.push({ cls: o, isStatic: true });
      else return out;
    }
  }
  /** 名前 name のフィールドを持つ、いちばん内側のクラス。なければ null */
  function fieldInScope(ctx, name) {
    for (const at of enclosing(ctx)) {
      const inst = instanceFields(at.cls).find(f => f.name === name);
      if (inst) return { at, field: inst, own: at === ctx };
      const sf = findStaticField(at.cls, name);
      if (sf) return { at, field: sf.field, own: at === ctx };
    }
    return null;
  }
  /** 型 t（クラス cls）の値のインスタンスのフィールドの型。書いたクラスの型パラメータを置き換える（class SB extends Box<String> の T v は String） */
  function instFieldType(cls, name, t) {
    for (let k = cls; k; k = k.superClass) {
      const f = k.fields.find(x => !x.static && x.name === name);
      if (f) return k.typeParams?.length ? substType(f.type, classTypeMap(k.typeParams, k === cls ? t : superView(cls, k, t))) : f.type;
    }
    return null;
  }
  /** this・Main.this の指すクラスの場所。外側のクラスのインスタンスがなければ誤り */
  function thisInScope(n, ctx) {
    if (!n.qualifier) {
      if (ctx.isStatic) throw err('static メソッドの中では this は使えません', n.loc, 'non-static variable this cannot be referenced from a static context');
      return ctx;
    }
    const chain = enclosing(ctx), i = chain.findIndex(at => at.cls.name === n.qualifier);
    if (i < 0) throw err(`${n.qualifier} は、この場所を囲むクラスではありません`, n.loc, classes.has(n.qualifier) ? `not an enclosing class: ${n.qualifier}` : 'cannot find symbol');
    if (chain.slice(0, i + 1).some(at => at.isStatic)) throw err(`ここには ${n.qualifier} のインスタンスがないので、${n.qualifier}.this は使えません`, n.loc, 'non-static variable this cannot be referenced from a static context');
    return chain[i];
  }

  /** 匿名クラスの型（Main$1）を、new の後ろに書いた型（Comparator<String>）にする。推論（List.of(new A() { … }) は List<A>）に使う */
  function plainType(t) { return anonTypes.get(t) ?? t; }

  /** <> の型引数が代入先から決まらない匿名クラス：書いたメソッドの引数・戻り値の型から決める（new Comparator<>() { public int compare(String a, String b) … } は String） */
  function inferFromBody(n, cls, sup) {
    const names = sup.builtin ? builtinTypeParams(sup.name) : (sup.typeParams ?? []).map(tp => tp.name);
    const found = {}, vars = new Set(names);
    // 代入先のない式（new Predicate<>() { … }.negate()・var の初期化子）では、本物は本体を見ずに Object にする
    const abs = n.standalone ? []
      : sup.builtin ? builtinAbstracts(sup.name, names)
      : [...sup.methods.values()].flat().filter(m => !m.static).map(m => ({ name: m.name, params: m.paramTypes, ret: m.returnType }));
    for (const a of abs) {
      const m = (cls.methods.get(a.name) ?? []).find(x => x.paramTypes.length === a.params.length);
      if (!m) continue;
      a.params.forEach((p, i) => unify(p, m.paramTypes[i], vars, found));
      if (a.ret && m.returnType !== 'void') unify(a.ret, m.returnType, vars, found);
    }
    if (!sup.builtin && !names.some(x => found[x])) return;   // コンストラクタの引数から決める（newGeneric）
    markType(n, 'typeArgs', names.map((x, i) => resolveVar(found[x]).type ?? (sup.builtin ? 'Object' : erasureOf(sup.typeParams[i]))));
  }

  /** new 型(引数) { … } の型（Main$1）。上の型を決めてから、本体をふつうのクラスと同じように調べる */
  function anonymousNew(n, locals, ctx) {
    const name = n.callee.name, cls = classes.get(n.anonymous);
    const sup = classes.get(name) ?? BUILTIN_CLASSES.get(name);
    if (!sup && (name === 'String' || BOXES[name] || name === 'StringBuilder' || name === 'Math')) {
      throw err(`${name} は final なので、匿名クラスで継ぐことはできません`, n.loc, `cannot inherit from final ${name}`);
    }
    knownType(n.genericType ?? name, n.callee.loc);
    const inheritable = sup && (!sup.builtin || name === 'Object' || name === 'Thread' || isSubtypeName(sup, 'Throwable') || builtinAbstracts(name, []).length > 0);
    if (!inheritable) throw err(`${name} をもとにした匿名クラスはまだ対応していません`, n.loc, `anonymous subclasses of ${name} are not supported yet`);
    if (sup.kind === 'enum') throw err(`enum の ${name} は new で作れません（定数を使います）`, n.loc, 'enum classes may not be instantiated');
    if (sup.node?.record || sup.node?.modifiers?.includes('final')) throw err(`${name} は final なので、匿名クラスで継ぐことはできません`, n.loc, `cannot inherit from final ${name}`);
    const argTypes = n.arguments.map(a => (isFn(a) ? '<lambda>' : plainType(expr(a, locals, ctx))));
    const checkFnArgs = (ps = []) => n.arguments.forEach((a, i) => { if (isFn(a)) checkFn(a, ps[i] ?? null, locals, ctx); });
    if (sup.kind === 'interface' && argTypes.length) {
      throw err(`インターフェース ${name} の匿名クラスには、引数を渡せません（インターフェースにはコンストラクタがありません）`, n.loc, 'anonymous class implements interface; cannot have arguments');
    }
    if (n.genericType?.endsWith('<>') && !n.typeArgs?.length) inferFromBody(n, cls, sup);
    let type = name;
    if (!sup.builtin) type = sup.typeParams?.length ? newGeneric(n, sup, argTypes, checkFnArgs, ctx) : checkNewArgs(n, sup, argTypes, checkFnArgs, ctx);
    else {
      if (name === 'Thread') checkThreadArgs(n, argTypes, checkFnArgs);
      if (n.genericType?.endsWith('<>')) type = `${name}<${n.typeArgs.join(',')}>`;
      else type = n.genericType ?? name;
    }
    markType(n, 'objType', type);
    // 決まった型を、クラスの宣言（implements・extends の型引数）に書き戻す
    cls.anon.type = type;
    if (sup.kind === 'interface') cls.node.interfaces = [type]; else cls.node.superClass.name = type;
    anonTypes.set(cls.name, type);
    const saved = { tvars, classTvarNames };
    cls.anonTvars = tvars;
    cls.captures = new Map();
    const outer = { locals, ctx };
    checkDuplicates(cls);
    checkFields(cls, outer);
    checkOverrides(cls);
    for (const m of [...cls.methods.values()].flat()) checkMethod(cls, m, outer);
    ({ tvars, classTvarNames } = saved);
    markType(n, 'anonCaptures', cls.captures);
    return cls.name;
  }

  /** new ArrayList<>() {{ … }} のブロックを調べる。this は、作った物（型は type。ADR-036） */
  function checkInitBlocks(n, type0, locals, ctx) {
    // <> の中身は、代入先から決めた印を使う（決まらなければ Object）
    const ta = n.typeArgs ?? (n.elemType ? [n.elemType] : MAP_TYPES.has(n.callee.name) ? ['Object', 'Object'] : ['Object']);
    const type = type0.endsWith('<>') ? `${n.callee.name}<${ta.join(',')}>` : type0;
    const cls = classes.get(n.initBlocks);
    const saved = { tvars, classTvarNames };
    cls.anon.type = type;
    cls.anonTvars = tvars;
    cls.captures = new Map();
    checkFields(cls, { locals, ctx }, type);
    ({ tvars, classTvarNames } = saved);
    return type0;
  }

  /** メソッドの中のクラスの名前が見えるのは、宣言から、囲む { } の終わりまで */
  function checkVisible(cls, loc) {
    const l = cls?.local;
    if (!l || !loc) return;
    const before = (a, b) => a.line < b.line || (a.line === b.line && a.column < b.column);
    if (before(loc, l.from) || before(l.to, loc)) {
      throw err(`クラス ${cls.name} は、宣言した { } の中だけで使えます（ほかの所でも使うなら、メソッドの外に書きます）`, loc, 'cannot find symbol');
    }
  }
  function knownType(t, loc) {
    knownTypeName(t, loc);
    // 組み込みの総称の型の型引数の数（Map<String>・String<Integer>。本物の JDK の表から）
    const base = baseType(t.replace(/(\[\])+$/, '')), n = typeArgs(t.replace(/(\[\])+$/, '')).length;
    if (!n || classes.has(base) || tvars.has(base) || isPrimitiveType(base)) return;
    const want = typeArity(base);
    if (want === 0) throw err(`${base} は型パラメータを持たないので、< > の型引数は書けません`, loc, `type ${base} does not take parameters`);
    if (want !== null && want !== n) throw err(`${base} の型引数は ${want} 個です（${n} 個書いています）`, loc, `wrong number of type arguments; required ${want}`);
  }
  function knownTypeName(t, loc) {
    const base = baseType(t.replace(/(\[\])+$/, ''));
    checkVisible(classes.get(base), loc);
    const targs = typeArgs(t.replace(/(\[\])+$/, ''));
    for (const a0 of targs) {
      const w = wildOf(a0);
      if (w && !w.bound) continue;
      const a = w ? w.bound : a0;
      if (isPrimitiveType(a)) throw err(`型引数にはプリミティブ型（${a}）は使えません（${boxType(a)} を使います）`, loc, 'unexpected type');
      knownType(a, loc);
    }
    // 型パラメータ（ADR-015）
    if (tvars.has(base)) return;
    if (classTvarNames.has(base)) {
      throw err(`static のメソッド・フィールドでは、クラスの型パラメータ ${base} は使えません（型パラメータはインスタンスごとに決まります）`, loc,
        `non-static type variable ${base} cannot be referenced from a static context`);
    }
    // 自作のクラスの型引数の数と境界（Box<String>・Pair<String,Integer>。ADR-015）
    const ucls = classes.get(base);
    if (ucls && targs.length) {
      const tps = ucls.typeParams ?? [];
      if (!tps.length) throw err(`クラス ${base} は型パラメータを持たないので、< > の型引数は書けません`, loc, `type ${base} does not take parameters`);
      if (tps.length !== targs.length) {
        throw err(`${base} の型引数は ${tps.length} 個です（${targs.length} 個書いています）`, loc, `wrong number of type arguments; required ${tps.length}`);
      }
      const map = classTypeMap(tps, t.replace(/(\[\])+$/, ''));
      tps.forEach((tp, i) => {
        if (tp.bound && !satisfiesBound(targs[i], substType(tp.bound, map))) {
          throw err(`型引数 ${targs[i]} は、${base} の型パラメータ ${tp.name} の条件（${tp.name} extends ${tp.bound}）を満たしません`, loc,
            `type argument ${targs[i]} is not within bounds of type-variable ${tp.name}`);
        }
      });
    }
    if (base === 'float') throw err('float はまだ対応していません（小数は double を使います）', loc, 'float is not supported yet');
    if (isPrimitiveType(base) || base === 'var' || base === 'void' || base === 'String' || base === 'Object' || base === 'Number') return;
    // AbstractMap.SimpleEntry：パーサーが、AbstractMap の中のクラスとして書いてあると確かめた名前だけ（印は import の形。ADR-039）
    if (Object.hasOwn(NESTED_JDK, base) && !classes.has(base)) {
      if (ast.imports.some(i => new RegExp(`^import\\s+java\\.util\\.${NESTED_JDK[base]}\\.(${base}|\\*)\\s*;`).test(i.trim()))) return;
      throw err(`${base} を使うには、${NESTED_JDK[base]}.${base} と書くか、ファイルの先頭に import java.util.${NESTED_JDK[base]}.${base}; を書きます`, loc, 'cannot find symbol');
    }
    if (base === 'Scanner' || base === 'Random' || COLL_SUPER[base]) { needImport(base === 'Entry' ? 'Map' : base, loc); return; }
    if ((JAVA_ATOMIC.has(base) || JAVA_CONCURRENT.has(base) || JAVA_LOCKS.has(base)) && !classes.has(base)) {
      needImport(base, loc);
      // Future<T>・Callable<T> は型引数 1 つ（ADR-023 段階 2）
      if ((base === 'Future' || base === 'Callable') && typeArgs(t).length > 1) throw err(`${base} の型引数は 1 個です（${typeArgs(t).length} 個書いています）`, loc, 'wrong number of type arguments; required 1');
      return;
    }
    if (base === 'StringBuilder') return;
    if (isBigType(base, classes) || (Object.hasOwn(JAVA_TIME, base) && !classes.has(base))) { needImport(base, loc); return; }
    if (base === 'Class' && !classes.has(base)) {
      if (targs.length > 1) throw err(`Class の型引数は 1 個です（${targs.length} 個書いています）`, loc, 'wrong number of type arguments; required 1');
      return;
    }
    if (FUNCTIONAL[base] && !classes.has(base)) { needImport(base, loc); return; }
    if (STREAM_TYPES.has(base) && !classes.has(base)) { needImport(base, loc); return; }
    if (JAVA_IO.has(base) && !classes.has(base)) { needImport(base, loc); return; }
    if (classes.has(base) || BUILTIN_CLASSES.has(base) || BOXES[base]) return;
    const known = missingClass(base, ast.imports);
    if (known) throw err(known[0], loc, known[1]);
    throw err(`型 ${base} が見つかりません（クラス名のつづりを確かめてください）`, loc, 'cannot find symbol');
  }

  /** クラスリテラルの型：Dog.class は Class<Dog>、int.class は Class<Integer>（JLS 15.8.2。ADR-030） */
  function classLiteralType(n) {
    const t = n.value, base = t.replace(/(\[\])+$/, '');
    if (tvars.has(base) || classTvarNames.has(base)) {
      throw err(`型パラメータ ${base} の .class は書けません（実行するときには、型引数は残っていません）`, n.loc, 'cannot select from a type variable');
    }
    if (base === 'void') return 'Class<Void>';
    if (BUILTIN_NAMES.has(base) && !classes.has(base)) { if (JAVA_UTIL.has(base) || JAVA_MATH.has(base) || Object.hasOwn(JAVA_TIME, base) || STREAM_PKG.has(base)) needImport(base, n.loc); } else knownType(t, n.loc);
    return `Class<${boxType(t)}>`;
  }

  /** final の変数への代入をコンパイルエラーにする（ローカル変数と、初期化子のある final のフィールド） */
  function requireAssignable(target, locals, ctx, compound = false) {
    if (target.type !== 'Identifier' && !(target.type === 'MemberExpression' && !target.computed)) return;
    const name = target.type === 'Identifier' ? target.name : target.property.name;
    if (target.type === 'Identifier' && locals.get(name) !== undefined) {
      const f = locals.find(name);
      // ラムダ式の中から、外側の変数に値を入れる（sum += x の形。ADR-010）
      if (f.lambdas.length) {
        const inner = !!f.lambdas[0].anonymous;
        throw err(`${inner ? '匿名クラス・メソッドの中のクラス' : 'ラムダ式'}の中から、外側の変数 ${name} に値を入れることはできません`, target.loc, effectivelyFinal(inner));
      }
      if (f.scope.resources?.has(name)) throw err(`try (…) の資源の変数 ${name} には、値を入れ直せません`, target.loc, `auto-closeable resource ${name} may not be assigned`);
      // final かどうかは、宣言したスコープの変数ごとに持つ（別のブロックの同じ名前の変数は別の変数）
      const fin = f.scope.info.get(name)?.final;
      if (fin === 'param') throw err(`final の引数 ${name} には、値を入れ直せません`, target.loc, `final parameter ${name} may not be assigned`);
      if (fin === 'loop') throw err(`拡張 for 文の final の変数 ${name} には、値を入れ直せません`, target.loc, `variable ${name} might already have been assigned`);
      if (fin) throw err(`final の変数 ${name} には、値を入れ直せません`, target.loc, `cannot assign a value to final variable ${name}`);
      const info = f.scope.infoOf(name);
      if (compound) info.compound++; else info.assigns++;
      return;
    }
    let cls = ctx.cls;
    // record の成分のフィールドは final：入れられるのは、書いた正準のコンストラクタの中だけ（コンパクトなものの中・ほかのメソッド・外からは不可。ADR-020）
    {
      const objT = target.type === 'Identifier' ? ctx.cls?.name
        : target.object.type === 'ThisExpression' ? thisInScope(target.object, ctx).cls?.name
          : target.object.type === 'Identifier' ? locals.get(target.object.name) ?? null : target.objType ?? null;
      const rc = objT && classes.get(baseType(objT));
      const own = target.type === 'Identifier' ? !locals.get(name) : true;
      if (own && rc?.record?.some(c => c.name === name)) {
        const inCtor = ctx.method?.kind === 'constructor' && !ctx.method.node?.recordInit && ctx.cls === rc
          && (target.type === 'Identifier' || target.object.type === 'ThisExpression');
        if (!inCtor) throw err(`record の成分 ${name} は final なので、値を入れ直せません`, target.loc, `cannot assign a value to final variable ${name}`);
      }
    }
    if (target.type === 'MemberExpression') {
      const ot = target.object.type === 'ThisExpression' ? thisInScope(target.object, ctx).cls.name : target.object.type === 'Identifier' && classes.has(target.object.name) ? target.object.name : null;
      cls = ot && classes.get(ot);
      if (!cls) return;
    }
    const f = target.type === 'Identifier' ? fieldInScope(ctx, name)?.field : cls.fields.find(x => x.name === name) ?? findStaticField(cls, name)?.field;
    if (f && f.final && f.init) {
      throw err(`final の${f.static ? ' static ' : ''}フィールド ${name} には、値を入れ直せません（定数です）`, target.loc,
        `cannot assign a value to ${f.static ? 'static final' : 'final'} variable ${name}`);
    }
  }

  /** 検査例外 t が、catch か throws で扱われているか。扱われていなければコンパイルエラー */
  function requireHandled(t, loc, ctx) {
    if (!t || !isCheckedException(t, classes)) return;
    // 先頭の fiCount 個は、ラムダ式の関数型インターフェースのメソッドの throws（Callable の Exception）。
    // それで許した例外は、ラムダ式に記録する（submit のラムダ式が Runnable と決まったら、エラーにする。ADR-023 段階 2）
    const hs = ctx.handled ?? [], k = ctx.fiCount ?? 0;
    if (hs.slice(k).some(h => assignable(t, h, classes))) return;
    if (hs.slice(0, k).some(h => assignable(t, h, classes))) {
      if (!ctx.fiLambda.fiThrown) Object.defineProperty(ctx.fiLambda, 'fiThrown', { value: [], enumerable: false, configurable: true });
      ctx.fiLambda.fiThrown.push({ t, loc });
      return;
    }
    throw err(`例外 ${t} は、try … catch で捕まえるか、メソッドに throws ${t} と書く必要があります`, loc,
      `unreported exception ${t}; must be caught or declared to be thrown`);
  }

  /** 式を、入れる先の型 target で調べる（ラムダ式・メソッド参照は target が要る。ADR-010） */
  function exprT(n, target, locals, ctx) {
    return isFn(n) ? checkFn(n, target, locals, ctx) : expr(n, locals, ctx);
  }

  /**
   * ラムダ式・メソッド参照を、入れる先の型 target（関数型インターフェース。分からなければ null）で調べる。
   * ラムダ式の引数の型・戻り値の型・とらえた変数の名前を、評価器のための印としてノードに付ける
   */
  function checkFn(n, target, locals, ctx) {
    const fd = target ? fiDescriptor(target, classes) : null;
    if (target && target !== 'var' && !fd) {
      throw err(`${target} は関数型インターフェースではないので、${n.type === 'MethodReference' ? 'メソッド参照' : 'ラムダ式'}は入れられません`, n.loc,
        `incompatible types: ${target.replace(/<.*>/, '')} is not a functional interface`);
    }
    // 入れる先のインターフェース。評価器が、キャスト・instanceof で値の型として見る（ADR-031）
    markType(n, 'fnType', fd ? baseType(target) : null);
    if (n.type === 'MethodReference') { checkMethodRef(n, fd, locals, ctx); return target ?? '<lambda>'; }
    if (fd && fd.params.length !== n.params.length) {
      throw err(`ラムダ式の引数の数（${n.params.length} 個）が、${baseType(target)} の ${fd.name} の引数の数（${fd.params.length} 個）と合いません`, n.loc,
        'incompatible types: incompatible parameter types in lambda expression');
    }
    Object.defineProperty(n, 'captures', { value: new Set(), enumerable: false, configurable: true });
    const inner = new Locals(locals, n);
    const types = n.params.map((p, i) => {
      if (p.varType) knownType(p.varType, p.loc);
      if (locals.declared(p.name)) throw redeclared(p.name, p.loc, ctx);
      const t = p.varType ?? fd?.params[i] ?? null;
      inner.vars.set(p.name, t);
      return t;
    });
    const ret = fd ? fd.ret : null;
    markType(n, 'paramTypes', types);
    markType(n, 'returnType', ret);
    // ラムダ式の本体で捕まえなくてよい検査例外は、外側のメソッドの throws でなく、関数型インターフェースのメソッドの throws
    // （Runnable の run は何も投げられない、Callable の call は Exception。分からない型なら外側のまま）
    const lctx = { ...ctx, lambda: { ret, returns: [] }, yields: undefined, collectorElem: undefined,
      handled: fd ? [...(fd.throws ?? [])] : ctx.handled, fiCount: fd ? (fd.throws ?? []).length : 0, fiLambda: n };
    if (n.expression) {
      if (ret && ret !== 'void') inferDiamond(n.body, ret);
      const t = exprT(n.body, ret === 'void' ? null : ret, inner, lctx);
      markType(n, 'bodyType', plainType(t));
      if (ret === 'void') {
        // void の関数型インターフェース（Consumer・Runnable）の本体は、文として書ける式（呼び出し・代入・++ など）だけ
        if (!/^(CallExpression|AssignmentExpression|UpdateExpression|NewExpression)$/.test(n.body.type)) {
          throw err(`${baseType(target)} のラムダ式は値を返しません（${baseType(target)} の ${fd.name} は void です）`, n.body.loc,
            'incompatible types: lambda body is not compatible with a void functional interface');
        }
      } else if (ret && !assignable(t, ret, classes, n.body)) {
        throw err(`ラムダ式は ${ret} の値を返します（${t} の値は返せません）`, n.body.loc, 'incompatible types: bad return type in lambda expression');
      } else markUnbox(n.body, t, ret);
    } else {
      stmt(n.body, inner, lctx);
      markType(n, 'bodyType', plainType(lctx.lambda.returns.find(t => t !== null)) ?? (canComplete(n.body) ? 'void' : null));
      if (ret && ret !== 'void' && canComplete(n.body)) {
        throw err(`ラムダ式の最後まで進むと、値を返さずに終わってしまいます（return で ${ret} の値を返します）`, n.loc,
          'incompatible types: bad return type in lambda expression');
      }
    }
    return target ?? '<lambda>';
  }

  /** メソッド参照（Integer::sum・String::length・System.out::println・Main::isEven・Point::new）の、メソッドがあるか */
  function checkMethodRef(n, fd, locals, ctx) {
    const o = n.object;
    const invalid = () => (!classes.has(o.name) && hasMethod(o.name, n.name) ? noMethod(o.name, n.name, n.loc)   // Integer::reverse（ADR-034）
      : err(`メソッド参照 ${n.text} のメソッドが見つかりません`, n.loc, 'invalid method reference'));
    // 本体の型（呼ぶメソッドの戻り値の型）を、map(String::length) などの結果の型に使う（ADR-011）
    const body = (t) => markType(n, 'bodyType', typeof t === 'string' ? t : null);
    const isTypeName = o.type === 'Identifier' && locals.get(o.name) === undefined && !fieldInScope(ctx, o.name);
    if (!isTypeName) {
      const ot = expr(o, locals, ctx);
      if (ot === 'PrintStream') body('void');
      else if (isBigType(ot, classes)) { if (!Object.hasOwn(BIGINTEGER_METHODS, n.name)) throw noMethod(ot, n.name, n.loc); body(BIGINTEGER_METHODS[n.name].ret); }
      else if (isTimeType(ot, classes)) { const m = timeMethod(ot, n.name); if (!m) throw noMethod(ot, n.name, n.loc); body(m.ret ?? m.rets[0]); }
      else if (ot && classes.get(baseType(ot))) body(findMethods(classes.get(baseType(ot)), n.name)[0]?.returnType);
      return;
    }
    // Math・Objects は型の表にない（変数の型には使わない）
    if (o.name === 'Objects' && !classes.has('Objects')) needImport('Objects', o.loc); else if (o.name !== 'Math') knownType(o.name, o.loc);
    const cls = classes.get(o.name);
    if (cls) {
      if (n.name === 'new') { body(o.name); return; }
      if (!findMethods(cls, n.name).length) throw invalid();
      body(findMethods(cls, n.name)[0].returnType);
      return;
    }
    // Thread::start・Thread::getName など（ADR-023）
    if (o.name === 'Thread') {
      const m = THREAD_STATIC[n.name] ?? THREAD_METHODS[n.name];
      if (!m) throw invalid();
      body(m.ret);
      return;
    }
    if (o.name === 'String') {
      if (n.name !== 'valueOf' && !(n.name in STRING_METHODS)) throw invalid();
      body(n.name === 'valueOf' ? 'String' : STRING_METHODS[n.name]);
      return;
    }
    // List::stream・Collection::stream・List::size など（受け手は引数の 1 つ目。flatMap(List::stream) で使う。ADR-011 追記）
    if (COLL_SUPER[o.name] && n.name !== 'new' && !STATIC_RETURNS[o.name]?.[n.name]) {
      const E = fd?.params?.[0] ? typeArgs(fd.params[0])[0] ?? null : null;
      const R = { stream: E ? `Stream<${E}>` : 'Stream', size: 'int', isEmpty: 'boolean' }[n.name];
      if (R === undefined) throw invalid();
      body(R);
      return;
    }
    // LocalDate::getYear・LocalDate::parse（ADR-038）
    if (isTimeType(o.name, classes)) {
      const m = timeMethod(o.name, n.name) ?? (Object.hasOwn(TIME[o.name].statics, n.name) ? TIME[o.name].statics[n.name] : null);
      if (!m) throw invalid();
      body(m.ret ?? m.rets[0]);
      return;
    }
    // BigInteger::add・BigInteger::valueOf・BigInteger::new（ADR-037）
    if (isBigType(o.name, classes)) {
      if (n.name !== 'new' && n.name !== 'valueOf' && !Object.hasOwn(BIGINTEGER_METHODS, n.name)) throw invalid();
      body(n.name === 'new' || n.name === 'valueOf' ? o.name : BIGINTEGER_METHODS[n.name].ret);
      return;
    }
    if (STATIC_RETURNS[o.name] || BOXES[o.name]) {
      if (!(STATIC_RETURNS[o.name]?.[n.name]) && !(n.name in WRAPPER_METHODS)) throw invalid();
      const r = STATIC_RETURNS[o.name]?.[n.name] ?? WRAPPER_METHODS[n.name];
      // Math::abs・Math::addExact などは、受け取る引数の型で形が決まる（当てはまる形がなければ誤り）
      const ps = o.name === 'Math' && fd?.params?.length ? fd.params.map(p => (p && (isPrimitiveType(p) || BOXES[p] || p === 'String') ? p : null)) : null;
      if (ps && mathForm(MATH_METHODS[n.name], ps) < 0) {
        const forms = MATH_METHODS[n.name].params.map(xs => `${n.name}(${xs.join(', ')})`).join('・');
        throw err(`メソッド参照 ${n.text} は、ここで渡される引数（${fd.params.join(', ')}）では呼べません（${forms}）`, n.loc, 'incompatible types: invalid method reference');
      }
      body(typeof r === 'function' && ps ? r(ps) : typeof r === 'function' && o.name !== 'Math' ? r(fd?.params ?? []) : r);
    }
  }

  function cond(n, locals, ctx) {
    const t = boxView(expr(n, locals, ctx));
    markUnbox(n, t, 'boolean');
    if (t !== null && t !== 'boolean' && t !== 'Boolean') {
      const hint = n.type === 'AssignmentExpression' && n.operator === '=' ? '（等しいかを調べるときは「=」ではなく「==」を使います）' : '';
      throw err(`条件には boolean（true か false）になる式を書きます${hint}`, n.loc, `incompatible types: ${t} cannot be converted to boolean`);
    }
  }

  function stmt(s, locals, ctx) {
    if (!s) return;
    switch (s.type) {
      case 'BlockStatement': {
        const inner = new Locals(locals);
        for (const x of s.body) stmt(x, inner, ctx);
        return;
      }
      case 'VariableDeclaration':
        for (const d of s.declarations) {
          knownType(d.varType, d.loc);
          if (locals.declared(d.id.name)) throw redeclared(d.id.name, d.loc, ctx);
          if (d.varType === 'var' && d.init?.anonymous) markType(d.init, 'standalone', true);
          let t = d.varType;
          if (d.init) {
            inferDiamond(d.init, t);
            if (t === 'var' && isFn(d.init)) {
              throw err(`var の変数 ${d.id.name} にはラムダ式を入れられません（Function<Integer, Integer> などの型を書きます）`, d.loc, `cannot infer type for local variable ${d.id.name}`);
            }
            const vt = exprT(d.init, t, locals, ctx);
            if (t === 'var') t = uncapture(vt);   // var の型は、キャプチャを戻した型（List<? extends Number>・Number。ADR-026）
            else if (!assignable(vt, t, classes, d.init)) throw incompatibleValue(vt, t, d.init);
            markUnbox(d.init, vt, t);
          }
          locals.vars.set(d.id.name, t);
          if (!d.init) locals.infoOf(d.id.name).noInit = true;
          if (s.kind === 'const' && d.init) locals.infoOf(d.id.name).final = 'local';   // 初期化子のない final（final int u;）は、後で 1 回だけ入れられる（checkBlankFinals）
        }
        return;
      case 'ExpressionStatement': expr(s.expression, locals, ctx); return;
      case 'LocalClassDeclaration': {   // ADR-036
        const cls = classes.get(s.name);
        if (!cls.inner) {   // record・enum・interface は static：外側の変数は使えない
          const saved = { tvars, classTvarNames, captured };
          checkDuplicates(cls);
          checkClass(cls, null, locals);
          ({ tvars, classTvarNames, captured } = saved);
          return;
        }
        const saved = { tvars, classTvarNames };
        cls.anonTvars = tvars;
        cls.captures = new Map();
        checkDuplicates(cls);
        checkClass(cls, { locals, ctx });
        ({ tvars, classTvarNames } = saved);
        return;
      }
      case 'IfStatement': cond(s.test, locals, ctx); stmt(s.consequent, new Locals(locals), ctx); stmt(s.alternate, new Locals(locals), ctx); return;
      case 'WhileStatement': cond(s.test, locals, ctx); stmt(s.body, new Locals(locals), ctx); return;
      case 'DoWhileStatement': stmt(s.body, new Locals(locals), ctx); cond(s.test, locals, ctx); return;
      case 'ForStatement': {
        const inner = new Locals(locals);
        if (s.init) (s.init.type === 'VariableDeclaration' ? stmt(s.init, inner, ctx) : expr(s.init, inner, ctx));
        if (s.test) cond(s.test, inner, ctx);
        if (s.update) expr(s.update, inner, ctx);
        stmt(s.body, new Locals(inner), ctx);
        return;
      }
      case 'ForOfStatement': {
        const ct = boundView(expr(s.right, locals, ctx));
        const isListType = isIterableType(ct);
        const userElem = isListType ? undefined : iterableElem(ct, classes);   // 自作の Iterable・Iterable<T>（ADR-021）
        if (userElem !== undefined) markType(s, 'iterableUser', true);
        if (ct !== null && MAP_TYPES.has(baseType(ct))) {
          throw err('マップはそのままでは拡張 for 文で繰り返せません（keySet()・values()・entrySet() を使います）', s.right.loc, 'for-each not applicable to expression type');
        }
        if (ct !== null && !isArrayType(ct) && !isListType && userElem === undefined) throw err('拡張 for 文（for (型 変数 : …)）で繰り返せるのは配列とリストだけです', s.right.loc, 'for-each not applicable to expression type');
        const inner = new Locals(locals);
        const et = ct === null ? null : isListType ? (typeArgs(ct)[0] ?? 'Object') : userElem !== undefined ? userElem : elemTypeOf(ct);
        const vt = s.varType === 'var' ? uncapture(et) : s.varType;
        if (s.varType !== 'var' && !assignable(et, vt, classes)) throw incompatible(et, vt, s.left.loc);
        if (locals.declared(s.left.name)) throw redeclared(s.left.name, s.left.loc, ctx);
        inner.vars.set(s.left.name, vt);
        if (s.final) inner.infoOf(s.left.name).final = 'loop';
        stmt(s.body, inner, ctx);
        return;
      }
      case 'SwitchStatement': {
        const dt = expr(s.discriminant, locals, ctx);
        checkOpenSwitch(s, dt);
        checkPatternCases(s, dt, 'statement');
        const inner = new Locals(locals);
        for (const c of s.cases) {
          const l = s.arrow || hasPattern(c) ? caseLocals(c, new Locals(inner), ctx) : inner;
          for (const x of c.consequent) stmt(x, l, ctx);
        }
        return;
      }
      case 'ReturnStatement': {
        // ラムダ式の本体の return は、ラムダ式の戻り値の型（ADR-010）
        if (ctx.initializer && !ctx.lambda) throw err('初期化ブロックの中では return は使えません', s.loc, 'return outside method');
        const rt = ctx.lambda ? ctx.lambda.ret : ctx.method?.returnType ?? null;
        if (!s.argument) {
          if (rt && rt !== 'void') throw err(`このメソッドは ${rt} の値を返します（return の後ろに値を書きます）`, s.loc, 'missing return value');
          return;
        }
        inferDiamond(s.argument, rt);
        const t = exprT(s.argument, rt, locals, ctx);
        if (ctx.lambda) ctx.lambda.returns.push(t);
        if (ctx.lambda && rt !== 'void' && !assignable(t, rt, classes, s.argument)) {
          throw err(`ラムダ式は ${rt} の値を返します（${t} の値は返せません）`, s.argument.loc, 'incompatible types: bad return type in lambda expression');
        }
        if (rt === 'void' || (!ctx.lambda && ctx.method && ctx.method.kind === 'constructor')) {
          throw err('void のメソッドからは値を返せません（return; だけを書きます）', s.argument.loc, 'incompatible types: unexpected return value');
        }
        if (!assignable(t, rt, classes, s.argument)) throw incompatibleValue(t, rt, s.argument);
        markUnbox(s.argument, t, rt);
        return;
      }
      case 'ThrowStatement': requireHandled(expr(s.argument, locals, ctx), s.loc, ctx); return;
      // synchronized (式) { … }：鍵にできるのは参照型の値だけ（ADR-023）
      case 'SynchronizedStatement': {
        const t = expr(s.object, locals, ctx);
        if (t !== null && isPrimitiveType(t)) throw err(`synchronized の ( ) に書けるのはオブジェクトだけです（${t} は基本型の値です）`, s.object.loc, 'unexpected type');
        stmt(s.body, locals, ctx);
        return;
      }
      case 'YieldStatement': {
        const t = expr(s.argument, locals, ctx);
        if (!ctx.yields) throw err('yield は switch 式の中で使います', s.loc, 'yield outside of switch expression');
        ctx.yields.push(t);
        return;
      }
      case 'TryStatement': {
        const tctx = { ...ctx, handled: [...(ctx.handled ?? []), ...s.handlers.flatMap(h => h.types)] };
        // try (資源)：資源の変数は本体だけのスコープ。型は AutoCloseable の下で、close() の検査例外も扱う（ADR-020）
        const rlocals = s.resources ? new Locals(locals) : locals;
        for (const r of s.resources ?? []) {
          let t;
          if (r.type === 'VariableDeclaration') {
            stmt(r, rlocals, tctx);
            t = rlocals.get(r.declarations[0].id.name);
            (rlocals.resources ??= new Set()).add(r.declarations[0].id.name);   // 入れ直しの文面が final の変数と違う
          } else t = expr(r, rlocals, tctx);
          resourceClose(t, r, tctx);
        }
        stmt(s.block, rlocals, tctx);
        for (const h of s.handlers) {
          h.types.forEach(t => knownType(t, h.loc));
          const inner = new Locals(locals);
          inner.vars.set(h.param.name, h.types.length === 1 ? h.types[0] : 'Exception');
          if (h.param.final) inner.infoOf(h.param.name).final = 'param';
          stmt(h.body, inner, ctx);
        }
        stmt(s.finalizer, locals, ctx);
        return;
      }
    }
  }

  /** 資源の型 t が AutoCloseable の下かを調べ、close() が投げうる検査例外を扱っているかを調べる（ADR-020） */
  function resourceClose(t, r, ctx) {
    if (!t) return;
    const b = baseType(t);
    const cls = classes.get(b) ?? BUILTIN_CLASSES.get(b);
    if (b !== 'Scanner' && !(cls && isSubtypeName(cls, 'AutoCloseable'))) {
      throw err(`try (…) の資源にできるのは、AutoCloseable を実装したクラスの値だけです（${t} は close() を持ちません）`, r.loc,
        'incompatible types: try-with-resources not applicable to variable type');
    }
    if (b === 'Scanner') return;
    // 呼ばれる close()：自作のクラスなら、そのメソッドの throws。インターフェースの型なら、その close() の throws
    const m = cls.builtin ? null : lookupOrder(cls).flatMap(k => k.methods.get('close') ?? []).find(x => !x.static && x.paramTypes.length === 0);
    const throwsList = m ? m.throws ?? [] : b === 'Closeable' ? ['IOException'] : b === 'AutoCloseable' ? ['Exception'] : [];
    for (const x of throwsList) requireHandled(x, r.loc, ctx);
  }

  /** 同じメソッドの中で、同じ名前の変数を 2 回宣言した（Locals はメソッドごとに作るので、たどれる範囲がメソッドの中） */
  function redeclared(name, loc, ctx) {
    const m = ctx.method;
    const where = m ? `${m.kind === 'constructor' ? 'constructor' : 'method'} ${m.name}(${m.paramTypes.join(',')})` : `class ${ctx.cls.name}`;
    return err(`変数 ${name} はすでに宣言されています（同じメソッドの中では、別の名前にします）`, loc, `variable ${name} is already defined in ${where}`);
  }

  /** 名前の型（ローカル → フィールド → クラス） */
  function nameType(name, locals, ctx, loc) {
    const found = locals.find(name);
    if (found) {
      // ラムダ式の外側の変数：間にあるラムダ式すべてがとらえる（評価器が、作るときに値を写す。ADR-010）
      if (found.lambdas.length) {
        captured.push({ scope: found.scope, name, loc, inner: !!found.lambdas[0].anonymous });
        for (const lam of found.lambdas) lam.captures.add(name, loc);
      }
      return found.type;
    }
    const f = fieldInScope(ctx, name);
    if (f) {
      if (!f.field.static && f.at.isStatic) {
        // static の入れ子のクラス・static メソッドの中の匿名クラスには外側のインスタンスがないので、外側のクラスのインスタンスのフィールドは使えない（本物と同じ文面）
        throw err(f.own ? `static メソッドの中では、インスタンスのフィールド ${name} は使えません`
          : ctx.outerCtx ? `static メソッドの中で作った${ctx.cls.local ? 'クラス' : '匿名クラス'}には、外側のクラス ${f.at.cls.name} のインスタンスがないので、そのフィールド ${name} は使えません`
            : `static の入れ子のクラスの中では、外側のクラス ${f.at.cls.name} のインスタンスのフィールド ${name} は使えません`, loc,
        `non-static variable ${name} cannot be referenced from a static context`);
      }
      return f.field.static ? f.field.type : instFieldType(f.at.cls, name, selfType(f.at.cls.name, f.at.cls.typeParams));
    }
    // Comparator は、implements で使う組み込みのインターフェースだが、Comparator.comparing(…) では static メソッドの持ち主
    checkVisible(classes.get(name), loc);
    if (classes.has(name) || (BUILTIN_CLASSES.has(name) && !BUILTIN_NAMES.has(name))) return `class:${name}`;
    if (BUILTIN_NAMES.has(name)) { needImport(name, loc); return `builtin:${name}`; }
    const known = /^[A-Z]/.test(name) ? missingClass(name, ast.imports) : null;   // BigInteger.valueOf(3)（ADR-034）
    if (known) throw err(known[0], loc, known[1]);
    if (siteLocalsOf.get(ctx.cls)?.find(name)) {
      throw err(`メソッドの中の ${ctx.cls.record ? 'record' : ctx.cls.kind} の中では、外側の変数 ${name} は使えません（class なら使えます）`, loc, `non-static variable ${name} cannot be referenced from a static context`);
    }
    throw err(`「${name}」という変数は宣言されていません（つづりと、宣言した場所（{ } の範囲）を確かめてください）`, loc, 'cannot find symbol');
  }

  /**
   * switch の値の型がキャプチャ・型パラメータ（V<? extends Integer> の get()・T extends Integer）のとき、case の定数は書けない
   * （javac は、定数をその型に入れられないと知らせる。計算は取り出してできるのに、switch はできない）
   */
  function checkOpenSwitch(n, dt) {
    if (!isCap(dt) && !tvars.has(dt)) return;
    const lit = n.cases.flatMap(c => c.tests ?? []).find(t => t.type === 'Literal' && t.value !== null);
    if (!lit) return;
    const want = unboxType(dt);
    throw err(`switch の値の型が ${dt} のときは、case に定数を書けません（${want !== dt ? `${want} の変数に入れてから switch します` : '型を決めた変数に入れてから switch します'}）`, lit.loc,
      `incompatible types: ${lit.jtype} cannot be converted to ${dt}`);
  }

  /**
   * switch 式の型（ADR-008）。各 case の値（-> の右の式・yield）の型をまとめる。
   * default がなければ、enum のすべての定数を case に書いたときだけ通す（本物と同じ）
   */
  function switchExprType(n, locals, ctx) {
    const dt = expr(n.discriminant, locals, ctx);
    checkOpenSwitch(n, dt);
    const enumNames = enumConstants(dt);
    const patterns = checkPatternCases(n, dt, 'expression');
    if (!patterns && !n.cases.some(c => c.default)) {
      const covered = new Set(n.cases.flatMap(c => c.tests.map(t => t.name)));
      if (!enumNames?.every(k => covered.has(k))) {
        throw err('switch 式には、どの値にも当てはまる default が必要です（enum なら、すべての定数の case を書きます）', n.loc,
          'the switch expression does not cover all possible input values');
      }
    }
    const yields = [];
    const inner = { ...ctx, yields };
    for (const c of n.cases) {
      const l = caseLocals(c, new Locals(locals), ctx);
      for (const st of c.consequent) stmt(st, l, inner);
    }
    const known = yields.filter(t => t !== null);
    if (!known.length) return null;
    if (known.every(t => t === known[0])) return known[0];
    if (known.every(t => isNumericType(unboxType(t)))) return known.map(unboxType).reduce(promote);
    return null;
  }

  // ── switch の型パターン（ADR-020） ──

  /** case の型パターンの変数を置いたスコープ（when の条件もここで調べる） */
  function caseLocals(c, l, ctx) {
    for (const t of c.tests) {
      if (t.type !== 'TypePattern') continue;
      if (l.declared(t.id.name)) throw redeclared(t.id.name, t.id.loc, ctx);
      l.vars.set(t.id.name, t.varType);
      if (t.guard) {
        const g = expr(t.guard, l, ctx);
        if (g && unboxType(g) !== 'boolean') throw incompatible(g, 'boolean', t.guard.loc);
      }
    }
    return l;
  }

  /**
   * 型パターン・case null のある switch を調べる：パターンの型（その型の値になりうるか）、前の case に必ず当てはまる case（支配）、
   * どの値にも当てはまるか（網羅）。パターンがあれば true
   */
  function checkPatternCases(n, dt, kind) {
    // enum の case は、定数の名前（書き間違えた case MONDY: は、どの値にも当てはまらないので、誤りにする。ADR-038）
    const constants = enumConstants(dt);
    for (const t of constants ? n.cases.flatMap(c => c.tests) : []) {
      if (t.type === 'Identifier' && !constants.includes(t.name)) throw err(`enum の ${dt} に、定数 ${t.name} はありません（${constants.slice(0, 7).join('・')}${constants.length > 7 ? ' など' : ''}）`, t.loc, 'cannot find symbol');
    }
    const isNull = (t) => t.type === 'Literal' && t.jtype === 'null';
    if (!n.cases.some(hasPattern) && !n.cases.some(c => c.tests.some(isNull))) return false;
    if (dt && isPrimitiveType(dt)) {
      const t = n.cases.flatMap(c => c.tests).find(x => x.type === 'TypePattern' || isNull(x));
      if (isNull(t)) throw err(`${dt} の値の switch に case null は書けません`, t.loc, `incompatible types: <null> cannot be converted to ${dt}`);
      throw err('基本型の値の switch には、型パターンはまだ書けません', t.loc, `incompatible types: ${dt} cannot be converted to ${boxType(dt)}`);
    }
    const seen = [];   // 前の case の、条件のない型パターンの型
    for (const c of n.cases) {
      for (const t of c.tests) {
        if (t.type === 'TypePattern') {
          knownType(t.varType, t.loc);
          if (dt && !castable(dt, t.varType)) throw incompatible(dt, t.varType, t.loc);
          if (seen.some(p => subtypeOf(t.varType, p))) throw err('この case は、前の case にいつも先に当てはまるので、ここまで来ません（狭い型の case を先に書きます）', t.loc, 'this case label is dominated by a preceding case label');
          if (!t.guard) seen.push(t.varType);
        } else if (!isNull(t) && seen.length) {
          throw err('この case は、前の型パターンの case にいつも先に当てはまるので、ここまで来ません（定数の case を先に書きます）', t.loc, 'this case label is dominated by a preceding case label');
        }
      }
    }
    const total = n.cases.some(c => c.default) || (dt && seen.some(p => subtypeOf(dt, p)));
    // 型パターンで網羅した switch 文は、default がなくても「どの case にも当てはまらずに抜ける」ことがない（canComplete）
    markType(n, 'exhaustive', true);
    if (!total) {
      throw err(`型パターンの switch ${kind === 'expression' ? '式' : '文'}には、どの値にも当てはまる default（か、${dt ?? 'Object'} の型パターン）が必要です`, n.loc,
        `the switch ${kind} does not cover all possible input values`);
    }
    return true;
  }

  /** 型 a の値は、いつも型 b の値でもあるか（支配・網羅。型引数は見ない） */
  function subtypeOf(a, b) {
    const x = baseType(a), y = baseType(b);
    if (x === y || y === 'Object') return true;
    const k = classes.get(x) ?? BUILTIN_CLASSES.get(x);
    if (k && isSubtypeName(k, y)) return true;
    return (COLL_SUPER[x] ?? []).includes(y);
  }

  /** 型 from の値が、型 to のこともあるか（型パターンの型が、switch の値の型と無関係でないか） */
  function castable(from, to) {
    if (subtypeOf(from, to) || subtypeOf(to, from)) return true;
    const a = classes.get(baseType(from)) ?? BUILTIN_CLASSES.get(baseType(from));
    const b = classes.get(baseType(to)) ?? BUILTIN_CLASSES.get(baseType(to));
    // インターフェースの型は、まだ書いていないクラスが両方を実装しうる（final のクラスと record は除く）
    const open = (k, o) => k?.kind === 'interface' && !(o && !o.builtin && (o.node?.record || o.node?.modifiers?.includes('final')));
    return open(a, b) || open(b, a);
  }

  /** 参照型 a と b の値が、同じ物を指すことがないと分かるか（== で比べるとコンパイルエラーになる組。分からない型は false。ADR-037） */
  function unrelated(a, b) {
    const arr = (t) => t.endsWith('[]');
    if (arr(a) && arr(b)) {
      const x = a.slice(0, -2), y = b.slice(0, -2);
      return isPrimitiveType(x) || isPrimitiveType(y) ? x !== y : unrelated(x, y);
    }
    if (arr(a) || arr(b)) { const o = baseType(arr(a) ? b : a); return SOLID.has(o) || classes.has(o) || Object.hasOwn(COLL_SUPER, o); }
    const x = baseType(a), y = baseType(b);
    if (x === y || subtypeOf(a, b) || subtypeOf(b, a) || assignable(a, b, classes) || assignable(b, a, classes)) return false;
    if (Object.hasOwn(NESTED_JDK, x) && Object.hasOwn(NESTED_JDK, y) && !classes.has(x) && !classes.has(y)) return true;   // SimpleEntry と SimpleImmutableEntry は別のクラス（ADR-039）
    if (SOLID.has(x) || SOLID.has(y)) {
      const o = SOLID.has(x) ? y : x, solid = SOLID.has(x) ? x : y;
      if (classes.get(o)?.kind === 'interface') return solid !== 'BigInteger';   // BigInteger は final ではない
      return SOLID.has(o) || classes.has(o) || Object.hasOwn(COLL_SUPER, o) || o === 'Number';
    }
    return classes.has(x) && classes.has(y) && !castable(a, b);
  }

  /** == と != の両側の型の組が正しいか（JLS 15.21。s == 'a'・a == 5・p == q（無関係のクラス）は誤り。ADR-037） */
  function checkComparable(n, a, b) {
    const known = (t) => t !== null && t !== 'void' && t !== '<lambda>';
    if (!known(a) || !known(b)) return;
    const op = n.operator, pa = isPrimitiveType(a), pb = isPrimitiveType(b);
    const show = (t) => (t === 'null' ? '<null>' : t);
    const incomparable = () => err(`「${op}」で ${a} と ${b} は比べられません（同じになることがない型の組です）`, n.loc, `incomparable types: ${show(a)} and ${show(b)}`);
    if (pa || pb) {
      const x = pa ? a : BOXES[a], y = pb ? b : BOXES[b];
      if (!x || !y) {
        const pair = [a, b];
        const hint = pair.includes('String') && pair.includes('char') ? '。1 文字の文字列は "a" のように " " で書き、equals で比べます'
          : pair.includes('null') ? '。null と比べられるのは、クラス型・配列などの変数だけです'
          : pair.includes('BigInteger') ? '。BigInteger どうしを equals か compareTo で比べます' : '';
        throw err(`「${op}」で ${a} と ${b} は比べられません${hint}`, n.loc, `bad operand types for binary operator '${op}'`);
      }
      if ((x === 'boolean') !== (y === 'boolean')) throw incomparable();
      return;
    }
    if (a !== 'null' && b !== 'null' && !isCap(a) && !isCap(b) && !tvars.has(baseType(a)) && !tvars.has(baseType(b)) && unrelated(a, b)) throw incomparable();
  }

  /** ラムダ式・メソッド参照の本体の型（調べたあと。分からなければ null） */
  function bodyTypeOf(a) { return a && a.bodyType && a.bodyType !== '<lambda>' ? a.bodyType : null; }

  /**
   * ストリーム・Optional のメソッドの戻り値の型（ADR-011）。fnTargets にラムダ式の入れる先の型を置く。
   * map(x -> …) のように、ラムダ式の本体の型で決まるものは、関数（あとで求める）を返す
   */
  function streamCallType(n, name, ot, argTypes, fnTargets, loc) {
    const b = baseType(ot);
    const notFound = () => noMethod(b, name, loc);
    if (b.startsWith('Optional')) {
      const T = b === 'OptionalInt' ? 'int' : b === 'OptionalDouble' ? 'double' : typeArgs(ot)[0] ?? null;
      const getter = b === 'OptionalInt' ? 'getAsInt' : b === 'OptionalDouble' ? 'getAsDouble' : 'get';
      switch (name) {
        case getter: case 'orElseThrow': case 'orElse': return T;
        case 'orElseGet': fnTargets[0] = T ? `Supplier<${boxType(T)}>` : null; return T;
        case 'isPresent': case 'isEmpty': case 'equals': return 'boolean';
        case 'ifPresent': fnTargets[0] = b === 'OptionalInt' ? 'IntConsumer' : b === 'OptionalDouble' ? 'DoubleConsumer' : `Consumer<${T ?? '_'}>`; return 'void';
        case 'toString': return 'String';
        case 'hashCode': return 'int';
      }
      throw notFound();
    }
    const prim = b !== 'Stream';
    const T = b === 'IntStream' ? 'int' : b === 'DoubleStream' ? 'double' : typeArgs(ot)[0] ?? null;
    const TB = T ? boxType(T) : '_';
    const P = b === 'IntStream' ? 'Int' : 'Double';
    const opt = b === 'Stream' ? (T ? `Optional<${T}>` : 'Optional') : `Optional${P}`;
    const pred = prim ? `${P}Predicate` : `Predicate<${TB}>`;
    const fromBody = (wrap) => () => { const r = bodyTypeOf(n.arguments[0]); return r && r !== 'void' ? wrap(boxType(r)) : baseType(wrap('X')); };
    switch (name) {
      case 'filter': fnTargets[0] = pred; return ot;
      case 'map':
        if (prim) { fnTargets[0] = `${P}UnaryOperator`; return ot; }
        fnTargets[0] = `Function<${TB},_>`;
        return fromBody(r => `Stream<${r}>`);
      // flatMap：ラムダ式の本体の型（Stream<R>・IntStream）から結果の型を決める。ストリームでなければ javac と同じエラー（ADR-011 追記）
      case 'flatMap':
        if (b === 'DoubleStream') break;
        fnTargets[0] = prim ? 'IntFunction<_>' : `Function<${TB},_>`;
        return () => {
          const r = bodyTypeOf(n.arguments[0]);
          if (!r || r === 'null') return prim ? b : 'Stream';
          const want = prim ? 'IntStream' : 'Stream';
          if (baseType(r) !== want) {
            throw err(`flatMap(…) のラムダ式は、ストリーム（${want}）を返します（${r} を返しています。1 つの値に変えるなら map を使います）`, n.loc,
              prim ? 'method flatMap in interface IntStream cannot be applied to given types;' : 'incompatible types: cannot infer type-variable(s) R');
          }
          return prim ? 'IntStream' : (typeArgs(r)[0] ? `Stream<${typeArgs(r)[0]}>` : 'Stream');
        };
      case 'mapToInt': if (prim) break; fnTargets[0] = `ToIntFunction<${TB}>`; return 'IntStream';
      case 'mapToDouble': if (prim) break; fnTargets[0] = `ToDoubleFunction<${TB}>`; return 'DoubleStream';
      case 'mapToObj': if (b !== 'IntStream') break; fnTargets[0] = 'IntFunction<_>'; return fromBody(r => `Stream<${r}>`);
      case 'boxed': if (!prim) break; return `Stream<${TB}>`;
      case 'asDoubleStream': if (b !== 'IntStream') break; return 'DoubleStream';
      case 'peek': case 'forEach': case 'forEachOrdered':
        fnTargets[0] = prim ? `${P}Consumer` : `Consumer<${TB}>`;
        return name === 'peek' ? ot : 'void';
      case 'distinct': case 'limit': case 'skip': return ot;
      case 'sorted': if (argTypes.length) { if (prim) break; fnTargets[0] = `Comparator<${TB}>`; } return ot;
      case 'count': return 'long';
      case 'sum': if (!prim) break; return T;
      case 'average': if (!prim) break; return 'OptionalDouble';
      case 'max': case 'min': if (!prim) fnTargets[0] = `Comparator<${TB}>`; return opt;
      case 'reduce':
        if (argTypes.length === 2) { fnTargets[1] = prim ? `${P}BinaryOperator` : `BinaryOperator<${TB}>`; return prim ? T : (T ?? argTypes[0]); }
        fnTargets[0] = prim ? `${P}BinaryOperator` : `BinaryOperator<${TB}>`;
        return opt;
      case 'anyMatch': case 'allMatch': case 'noneMatch': fnTargets[0] = pred; return 'boolean';
      case 'findFirst': case 'findAny': return opt;
      case 'toList': if (prim) break; return T ? `List<${T}>` : 'List';
      case 'toArray': return prim ? `${T}[]` : 'Object[]';
      case 'collect': {
        if (prim) break;
        const ct = argTypes[0];
        return ct && ct.startsWith('Collector:') ? ct.slice(10) || null : null;
      }
    }
    throw notFound();
  }

  /**
   * Collectors.toList() などの型（'Collector:結果の型'。collect の戻り値になる）。E はストリームの要素の型（collect の引数の中だけ分かる）
   */
  function collectorType(n, name, argTypes, fnTargets, E) {
    const EB = E ? boxType(E) : null;
    const res = (t) => `Collector:${t}`;
    const down = (i) => {   // 下流の Collector の結果の型（省略は toList）
      const d = argTypes[i];
      return d === undefined ? (EB ? `List<${EB}>` : 'List') : d && d.startsWith('Collector:') ? d.slice(10) : null;
    };
    /** i 番目の引数（TreeMap::new・() -> new TreeMap<>()）が作るマップのクラス。引数が count 個でなければ Map */
    const mapOf = (i, count) => {
      const a = argTypes.length === count ? n.arguments[i] : null;
      const t = a && (a.type === 'MethodReference' && a.name === 'new' ? a.object.name : baseType(bodyTypeOf(a)));
      return MAP_TYPES.has(t) ? t : 'Map';
    };
    const keyOf = (i) => { const r = bodyTypeOf(n.arguments[i]); return r && r !== 'void' ? boxType(r) : null; };
    switch (name) {
      case 'toList': return res(EB ? `List<${EB}>` : 'List');
      case 'toSet': return res(EB ? `Set<${EB}>` : 'Set');
      case 'joining': return res('String');
      case 'counting': return res('Long');
      case 'summingInt': fnTargets[0] = `ToIntFunction<${EB ?? '_'}>`; return res('Integer');
      case 'averagingInt': fnTargets[0] = `ToIntFunction<${EB ?? '_'}>`; return res('Double');
      case 'partitioningBy': {
        fnTargets[0] = `Predicate<${EB ?? '_'}>`;
        const v = down(1);
        return res(v ? `Map<Boolean,${v}>` : 'Map');
      }
      case 'groupingBy':
        fnTargets[0] = `Function<${EB ?? '_'},_>`;
        // groupingBy(分け方, TreeMap::new, 下流)：入れる先のマップを自分で作る形（ADR-038 で直した）
        if (argTypes.length === 3) fnTargets[1] = 'Supplier<_>';
        return () => { const k = keyOf(0), v = down(argTypes.length === 3 ? 2 : 1), M = mapOf(1, 3); return res(k && v ? `${M}<${k},${v}>` : M); };
      case 'toMap':
        fnTargets[0] = `Function<${EB ?? '_'},_>`;
        fnTargets[1] = `Function<${EB ?? '_'},_>`;
        if (argTypes.length > 2) fnTargets[2] = 'BinaryOperator<_>';
        if (argTypes.length === 4) fnTargets[3] = 'Supplier<_>';
        return () => { const k = keyOf(0), v = keyOf(1), M = mapOf(3, 4); return res(k && v ? `${M}<${k},${v}>` : M); };
    }
    throw noMethod('Collectors', name, n.callee.loc);
  }

  /**
   * コレクションの、ラムダ式を受け取るメソッドの戻り値の型（ADR-010）。fnTargets に引数の関数型インターフェースの型を置く。
   * 当てはまらなければ undefined
   */
  function lambdaMethodType(n, ot, name, argTypes, fnTargets) {
    const b = baseType(ot);
    const [A = null, B = null] = typeArgs(ot);
    const one = (t) => { fnTargets[argTypes.length - 1] = t; };
    if (LIST_TYPES.has(b) || SET_TYPES.has(b) || QUEUE_TYPES.has(b)) {
      switch (name) {
        case 'stream': return A ? `Stream<${A}>` : 'Stream';   // ADR-011
        case 'forEach': one(A ? `Consumer<${A}>` : 'Consumer'); return 'void';
        case 'removeIf': one(A ? `Predicate<${A}>` : 'Predicate'); return 'boolean';
      }
      if (LIST_TYPES.has(b) && name === 'replaceAll') { one(A ? `UnaryOperator<${A}>` : 'UnaryOperator'); return 'void'; }
      if (LIST_TYPES.has(b) && name === 'sort' && argTypes[0] === '<lambda>') { one(A ? `Comparator<${A}>` : 'Comparator'); return 'void'; }
    }
    if (MAP_TYPES.has(b)) {
      const K = A ?? 'Object', V = B ?? 'Object';
      const keyVal = (i, T) => { if (!assignable(argTypes[i], T, classes)) throw err(`マップ ${ot} の${T === K ? 'キー' : '値'}に ${argTypes[i]} の値は使えません`, n.loc, `method ${name} in ${ownerText(b)} cannot be applied to given types;`); };
      switch (name) {
        case 'forEach': one(`BiConsumer<${K},${V}>`); return 'void';
        case 'replaceAll': one(`BiFunction<${K},${V},${V}>`); return 'void';
        case 'merge': keyVal(0, K); keyVal(1, V); one(`BiFunction<${V},${V},${V}>`); return V;
        case 'computeIfAbsent': keyVal(0, K); one(`Function<${K},${V}>`); return V;
        case 'computeIfPresent': case 'compute': keyVal(0, K); one(`BiFunction<${K},${V},${V}>`); return V;
      }
    }
    return undefined;
  }

  /** new HashMap<>(…)・new HashSet<>(…) の引数（なし・容量の int・同じ種類のコレクション。ADR-009） */
  /** Random のメソッドの呼び出しの型（ADR-022）。引数の数と型を、本物の多重定義と同じく調べる */
  /** 表のメソッドの呼び出しの型と、投げうる検査例外（表の throws）の確かめ（ADR-023 段階 2） */
  function throwingCall(table, clsName, n, name, argTypes, loc, ctx) {
    const r = tableCallType(table, clsName, n, name, argTypes, loc);
    for (const t of (Object.hasOwn(table, name) ? table[name].throws : null) ?? []) requireHandled(t, n.loc, ctx);
    // get(時間, 単位) は時間切れの TimeoutException も
    if (clsName === 'Future' && name === 'get' && argTypes.length === 2) requireHandled('TimeoutException', n.loc, ctx);
    return r;
  }

  /**
   * プール・Future・CountDownLatch・ReentrantLock・Lock のメソッドの呼び出しの型（ADR-023 段階 2）。当てはまらなければ undefined。
   * submit(ラムダ式) は、javac と同じく、本体が値を返せば Callable（Future<値の型>）、返さなければ Runnable（Future<?>）。
   * どちらかを決めるのは本体を調べたあとなので、いったん Callable<_> として調べ、Runnable だったら、Callable だから許した
   * 検査例外がないかを確かめる（Runnable の run は何も投げられない）
   */
  function concurrentCallType(n, ot, name, argTypes, fnTargets, loc, ctx) {
    const b = baseType(ot);
    if (b === 'ExecutorService') {
      if (name === 'submit' || name === 'execute') {
        if (argTypes.length !== 1) {
          throw err(`ExecutorService の ${name} に渡すのは、実行する処理 1 つです`, n.loc, `no suitable method found for ${name}(${argTypes.length ? argTypes.join(',') : 'no arguments'})`);
        }
        const a0 = argTypes[0], arg = n.arguments[0];
        const mark = (k) => markType(n, 'taskKind', k);
        if (name === 'execute') {
          fnTargets[0] = 'Runnable';
          if (!isFn(arg) && a0 !== 'null' && !assignable(a0, 'Runnable', classes)) throw incompatible(a0, 'Runnable', arg.loc);
          mark('run');
          return 'void';
        }
        if (isFn(arg)) {
          fnTargets[0] = 'Callable<_>';
          return () => {
            const bt = bodyTypeOf(arg);
            if (bt === 'void') {
              mark('run');
              const used = arg.fiThrown?.[0];
              if (used) throw err(`例外 ${used.t} は、try … catch で捕まえるか、メソッドに throws ${used.t} と書く必要があります`, used.loc,
                `unreported exception ${used.t}; must be caught or declared to be thrown`);
              return 'Future<?>';
            }
            mark('call');
            return bt ? `Future<${boxType(bt)}>` : 'Future';
          };
        }
        if (a0 !== 'null' && baseType(a0) === 'Callable' || (a0 && classes.get(baseType(a0)) && isSubtypeName(classes.get(baseType(a0)), 'Callable'))) {
          mark('call');
          const V = baseType(a0) === 'Callable' ? typeArgs(a0)[0] : declaredSuperArgs(classes.get(baseType(a0)), 'Callable', a0)?.[0];
          return V ? `Future<${V}>` : 'Future';
        }
        if (a0 === 'null' || assignable(a0, 'Runnable', classes)) { mark('run'); return 'Future<?>'; }
        throw err(`ExecutorService の submit に渡せるのは、実行する処理（Runnable か Callable）です（${a0} は渡せません）`, n.loc, `no suitable method found for submit(${a0})`);
      }
      return throwingCall(EXECUTOR_METHODS, 'ExecutorService', n, name, argTypes, loc, ctx);
    }
    if (b === 'Future') {
      const r = throwingCall(FUTURE_METHODS, 'Future', n, name, argTypes, loc, ctx);
      if (r !== 'T') return r;
      const V = typeArgs(ot)[0];
      return !V || V.startsWith('?') ? 'Object' : V;
    }
    if (b === 'CountDownLatch') {
      const r = throwingCall(LATCH_METHODS, 'CountDownLatch', n, name, argTypes, loc, ctx);
      return name === 'await' && argTypes.length === 2 ? 'boolean' : r;
    }
    if (b === 'ReentrantLock') return throwingCall(RLOCK_METHODS, 'ReentrantLock', n, name, argTypes, loc, ctx);
    if (b === 'Lock') return throwingCall(LOCK_METHODS, 'Lock', n, name, argTypes, loc, ctx);
    if (b === 'TimeUnit') return name === 'name' ? 'String' : name === 'ordinal' ? 'int' : undefined;
    return undefined;
  }

  /** enum（自作・java.time）の型 t の、定数の名前。enum でなければ null */
  function enumConstants(t) {
    const cls = t && classes.get(t);
    if (cls?.kind === 'enum') return cls.fields.filter(f => f.enumConstant).map(f => f.name);
    return isTimeType(t, classes) && TIME[t].enum ? TIME[t].enum.constants.map(k => k.__enum.name) : null;
  }
  function timeMethod(t, name) { return Object.hasOwn(TIME[t].methods, name) ? TIME[t].methods[name] : null; }
  /** java.time のメソッドの呼び出しの型。表の形（params）の順に当てはまるものを選ぶ（ADR-038） */
  function timeCallType(table, cls, n, name, argTypes, loc) {
    const ts = argTypes.map(boundView);
    tableCallType(table, cls, n, name, ts, loc);
    const m = Object.hasOwn(table, name) ? table[name] : null;
    if (!m) return OBJECT_RETURNS[name];
    const i = Math.max(0, m.params.findIndex(ps => ps.length === ts.length && ps.every((p, k) => ts[k] === null || (isPrimitiveType(p) ? widens(unboxType(ts[k]), p) : assignable(ts[k], p, classes)))));
    m.params[i].forEach((p, k) => markUnbox(n.arguments[k], ts[k], p));
    markType(n, 'libParams', m.params[i]);   // 例外の文面（Cannot invoke "java.time.LocalDate.plusDays(long)"）に使う
    return m.rets ? m.rets[i] : m.ret;
  }

  /** 表（THREAD_METHODS など）にあるメソッドの呼び出しの型。引数の数と型を、本物の多重定義と同じく調べる（ADR-023） */
  function tableCallType(table, clsName, n, name, argTypes, loc) {
    const m = Object.hasOwn(table, name) ? table[name] : null;
    // 表にない equals・hashCode・toString は Object のもの
    if (!m && OBJECT_RETURNS[name] && argTypes.length === (name === 'equals' ? 1 : 0)) return OBJECT_RETURNS[name];
    if (!m) throw noMethod(clsName, name, loc);
    const fits = (ps) => ps.length === argTypes.length
      && ps.every((p, i) => argTypes[i] === null || (isPrimitiveType(p) ? widens(unboxType(argTypes[i]), p) : assignable(argTypes[i], p, classes)));
    if (!m.params.some(fits)) {
      const forms = m.params.map(ps => `${name}(${ps.join(', ')})`).join('・');
      throw err(`${clsName} の ${name} に渡す引数の数か型が合いません（${forms}）`, n.loc,
        m.params.length > 1 || m.overloaded ? `no suitable method found for ${name}(${argTypes.length ? argTypes.join(',') : 'no arguments'})` : `method ${name} in ${TIME[clsName]?.enum ? 'enum' : 'class'} ${clsName} cannot be applied to given types;`);
    }
    return m.ret;
  }

  function randomCallType(n, name, argTypes, loc) {
    const m = RANDOM_METHODS[name];
    if (!m) throw noMethod('Random', name, loc);
    const fits = (ps) => ps.length === argTypes.length && ps.every((p, i) => argTypes[i] === null || widens(unboxType(argTypes[i]), p));
    if (!m.params.some(fits)) {
      const forms = m.params.map(ps => `${name}(${ps.join(', ')})`).join('・');
      throw err(`Random の ${name} に渡す引数の数か型が合いません（${forms}）`, n.loc,
        m.params.length > 1 ? `no suitable method found for ${name}(${argTypes.join(',')})` : `method ${name} in class Random cannot be applied to given types;`);
    }
    return m.ret;
  }

  /** 比べ方として渡せる型か（Comparator と、それを実装した自作のクラス） */
  function isComparator(t) { return baseType(t) === 'Comparator' || (classes.has(baseType(t)) && isSubtypeName(classes.get(baseType(t)), 'Comparator')); }

  /**
   * new ArrayList<>(コレクション)・new HashMap<>(マップ) の写す元の要素の型が、作る物の要素の型に入るか（ArrayList<String> に Integer のリストは写せない）。
   * 作る物の型引数は、書いたもの（new ArrayList<String>(…)）か、代入先から決めたもの（<>）
   */
  function checkCopyElems(n, name, a) {
    if (!a || !COLL_SUPER[baseType(a)] || ENTRY_TYPES.has(baseType(a))) return;
    const isMapCls = MAP_TYPES.has(name), need = isMapCls ? 2 : 1;
    if (isMapCls !== MAP_TYPES.has(baseType(a))) return;
    const diamond = !!n.genericType?.endsWith('<>');
    const explicit = typeArgs(n.genericType ?? '');
    const want = explicit.length ? explicit : n.typeArgs ?? [], have = typeArgs(a);
    if (want.length < need || have.length < need) return;
    for (let i = 0; i < need; i++) {
      const w = wildOf(have[i]);
      const h = w ? (w.kind === 'extends' ? w.bound : null) : have[i];
      if (h === null || wildOf(want[i]) || assignable(h, want[i], classes)) continue;
      // Map.of("p", 1, "q", 2.5) のように、呼び出しの結果の要素の型を Object とまとめたものは、本物ではもっと細かい型（Number）なので見送る
      if (h === 'Object' && n.arguments[0]?.type === 'CallExpression') continue;
      throw err(`${name}<${want.join(',')}> に、${uncapture(a)} の${isMapCls ? (i === 0 ? 'キー' : '値') : '要素'}は写せません（${uncapture(h)} は ${want[i]} ではありません）`, n.loc,
        diamond ? `incompatible types: cannot infer type arguments for ${name}<>` : `no suitable constructor found for ${name}(${a})`);
    }
  }

  function checkCollectionCtor(n, name, argTypes) {
    if (argTypes.length === 0) return;
    const a = boundView(argTypes[0]);
    const isMapCls = MAP_TYPES.has(name);
    const ok = argTypes.length === 1 && (a === null
      || (name.startsWith('Tree') && (a === '<lambda>' || isComparator(a)))
      || (name !== 'TreeMap' && name !== 'TreeSet' && widens(unboxType(a), 'int'))
      || (isMapCls ? MAP_TYPES.has(baseType(a)) : isIterableType(a)));
    if (!ok) throw err(`${name} を作るときに渡せるのは、${isMapCls ? 'マップ' : 'コレクション'}${name.startsWith('Tree') ? '' : 'か容量（int）'}だけです`, n.loc, `no suitable constructor found for ${name}(${argTypes.join(',')})`);
  }

  /**
   * new LinkedList<>(…)・new Stack<>()・new ArrayDeque<>(…)・new PriorityQueue<>(…) の引数（ADR-019）。
   * LinkedList：なし・コレクション、Stack：なし、ArrayDeque：なし・容量・コレクション、
   * PriorityQueue：なし・容量・比べ方・(容量, 比べ方)・コレクション
   */
  function checkQueueCtor(n, name, argTypes) {
    const [a, b2] = argTypes;
    const isInt = (t) => t === null || widens(unboxType(t), 'int');
    const isCmp = (t) => t === null || t === '<lambda>' || isComparator(t);
    const isColl = (t) => t === null || isIterableType(t);
    let ok;
    switch (argTypes.length) {
      case 0: ok = true; break;
      case 1: ok = name === 'LinkedList' ? isColl(a)
        : name === 'ArrayDeque' ? isInt(a) || isColl(a)
          : name === 'PriorityQueue' ? isInt(a) || isCmp(a) || isColl(a) : false;
        break;
      case 2: ok = name === 'PriorityQueue' && isInt(a) && isCmp(b2); break;
      default: ok = false;
    }
    if (!ok) {
      const forms = { LinkedList: '()・(コレクション)', Stack: '()', ArrayDeque: '()・(容量)・(コレクション)', PriorityQueue: '()・(容量)・(比べ方)・(容量, 比べ方)・(コレクション)' }[name];
      throw err(`${name} を作るときに渡せる引数の形は ${forms} です`, n.loc, n.genericType?.endsWith('<>') ? `cannot infer type arguments for ${name}<>` : `no suitable constructor found for ${name}(${argTypes.join(',')})`);
    }
  }

  /** Map のメソッドの戻り値の型（キー・値の型も確かめる。ADR-009） */
  function mapCallType(n, name, ot, argTypes, loc) {
    const [K = 'Object', V = 'Object'] = typeArgs(ot);
    const need = (i, T) => {
      inferDiamond(n.arguments[i], T);   // m.put("a", new ArrayList<>()) の <> は値の型から
      if (!assignable(argTypes[i], T, classes)) {
        throw err(`マップ ${ot} の${i === 0 && name !== 'getOrDefault' ? 'キー' : '値'}に ${argTypes[i]} の値は使えません（キーは ${K}、値は ${V} です）`, n.loc,
          `method ${name} in ${ownerText(baseType(ot))} cannot be applied to given types;`);
      }
    };
    switch (name) {
      case 'size': case 'hashCode': return 'int';
      case 'isEmpty': case 'containsKey': case 'containsValue': case 'equals': return 'boolean';
      case 'get': case 'remove': return V;
      case 'getOrDefault': need(1, V); return V;
      case 'put': case 'putIfAbsent': case 'replace': need(0, K); need(1, V); return V;
      case 'clear': case 'putAll': return 'void';
      case 'keySet': return `Set<${K}>`;
      case 'values': return `Collection<${V}>`;
      case 'entrySet': return `Set<Entry<${K},${V}>>`;
      case 'toString': return 'String';
      case 'firstKey': case 'lastKey': if (baseType(ot) === 'TreeMap') return K; break;
    }
    throw noMethod(baseType(ot), name, loc, `マップ（${baseType(ot)}）`);
  }

  /**
   * addAll(コレクション) の引数は Collection<? extends E>（List<Integer> に List<String> は足せない。? extends Number のリストには
   * 何も足せない。ADR-026）。List は addAll(位置, …) もあるので javac は「当てはまるメソッドがない」、ほかは「渡せない」と書く
   */
  function collAllArg(n, ot, E, argTypes, i) {
    const a = argTypes[i], arg = n.arguments[i];
    // 空の List.of()・Set.of() は、要素の型が渡す先から決まる
    if (arg?.type === 'CallExpression' && arg.callee.property?.name === 'of' && arg.arguments.length === 0) return;
    if (!a || !E || assignable(a, `Collection<? extends ${E}>`, classes)) return;
    const b = baseType(ot);
    const javac = LIST_TYPES.has(b) ? `no suitable method found for addAll(${argTypes.join(',')})`
      : `method addAll in ${ADDALL_OWNER[b] ?? ownerText(b).replace('<E>', '<E#1>')} cannot be applied to given types;`;
    throw err(`${E} の要素の入れ物に、${a} の要素は足せません`, n.loc, javac);
  }

  /** Set・Collection のメソッドの戻り値の型（ADR-009） */
  function setCallType(n, name, ot, argTypes, loc) {
    const E = typeArgs(ot)[0] ?? 'Object';
    if (name === 'addAll') collAllArg(n, ot, E, argTypes, 0);
    switch (name) {
      case 'size': case 'hashCode': return 'int';
      // remove は Collection.remove(Object)：受け手が ArrayList・LinkedList でも、値で除く（ADR-019）
      case 'remove': markType(n, 'argTypes', ['Object']); return 'boolean';
      case 'isEmpty': case 'contains': case 'equals': case 'containsAll': case 'addAll': case 'removeAll': case 'retainAll': return 'boolean';
      case 'add':
        if (!assignable(argTypes[0], E, classes)) {
          throw err(`${E} の集合に ${argTypes[0]} の値は入れられません`, n.loc, `method add in ${ownerText(baseType(ot))} cannot be applied to given types;`);
        }
        return 'boolean';
      case 'clear': return 'void';
      case 'toString': return 'String';
      case 'iterator': return `Iterator<${E}>`;
      case 'first': case 'last': if (baseType(ot) === 'TreeSet') return E; break;
    }
    throw noMethod(baseType(ot), name, loc);
  }

  /** Iterator のメソッドの戻り値の型 */
  function iteratorCallType(name, ot, loc) {
    switch (name) {
      case 'hasNext': return 'boolean';
      case 'next': return typeArgs(ot)[0] ?? 'Object';
      case 'remove': return 'void';
    }
    throw noMethod('Iterator', name, loc);
  }

  /** Map.Entry のメソッドの戻り値の型（ADR-009） */
  function entryCallType(name, ot, argTypes, loc) {
    const [K = 'Object', V = 'Object'] = typeArgs(ot);
    switch (name) {
      case 'getKey': return K;
      case 'getValue': case 'setValue': return V;
      case 'toString': return 'String';
      case 'equals': return 'boolean';
      case 'hashCode': return 'int';
    }
    throw noMethod('Entry', name, loc, 'Map.Entry');
  }

  /**
   * Queue・Deque・ArrayDeque・PriorityQueue のメソッドと、LinkedList・Stack のキュー・スタックのメソッドの戻り値の型（ADR-019）。
   * LinkedList・Stack の List のメソッドは undefined を返し、listCallType に任せる
   */
  function queueCallType(n, name, ot, argTypes, loc) {
    const b = baseType(ot);
    const E = typeArgs(ot)[0] ?? 'Object';
    const elemArg = () => {
      inferDiamond(n.arguments[0], E);
      if (argTypes.length !== 1 || !assignable(argTypes[0], E, classes)) {
        throw err(`${E} の${b === 'Stack' ? 'スタック' : 'キュー'}に ${argTypes[0] ?? '（なし）'} の値は入れられません`, n.loc, `method ${name} in ${ownerText(b)} cannot be applied to given types;`);
      }
      markUnbox(n.arguments[0], argTypes[0], E);
    };
    const isQueue = b !== 'Stack';   // Queue のメソッドを持つ（LinkedList・ArrayDeque・PriorityQueue・Queue・Deque）
    const isDeque = /^(Deque|ArrayDeque|LinkedList)$/.test(b);
    if (b === 'Stack') {
      switch (name) {
        case 'push': elemArg(); return E;
        case 'pop': case 'peek': return E;
        case 'empty': return 'boolean';
        case 'search': return 'int';
      }
      return undefined;
    }
    if (isQueue) {
      switch (name) {
        case 'offer': elemArg(); return 'boolean';
        case 'poll': case 'element': case 'peek': return E;
        case 'remove': if (argTypes.length === 0) return E; break;
        case 'add': if (!LIST_TYPES.has(b)) { elemArg(); return 'boolean'; } break;
      }
    }
    if (isDeque) {
      switch (name) {
        case 'push': case 'addFirst': case 'addLast': elemArg(); return 'void';
        case 'offerFirst': case 'offerLast': elemArg(); return 'boolean';
        case 'pop': case 'removeFirst': case 'removeLast': case 'pollFirst': case 'pollLast':
        case 'getFirst': case 'getLast': case 'peekFirst': case 'peekLast': return E;
      }
    }
    if (LIST_TYPES.has(b)) return undefined;
    if (name === 'addAll') collAllArg(n, ot, E, argTypes, 0);
    switch (name) {
      case 'size': case 'hashCode': return 'int';
      case 'remove': markType(n, 'argTypes', ['Object']); return 'boolean';   // Collection.remove(Object)
      case 'isEmpty': case 'contains': case 'equals': case 'addAll': return 'boolean';
      case 'clear': return 'void';
      case 'toString': return 'String';
      case 'iterator': return `Iterator<${E}>`;
    }
    throw noMethod(b, name, loc);
  }

  /** ArrayList・List のメソッドの戻り値の型（引数の型も確かめる。ADR-007） */
  function listCallType(n, name, ot, argTypes, loc) {
    markType(n, 'argTypes', argTypes);   // remove(int) と remove(Object) の区別に使う
    const E = typeArgs(ot)[0] ?? 'Object';
    const elemArg = (i) => {
      inferDiamond(n.arguments[i], E);
      if (!assignable(argTypes[i], E, classes)) {
        // add は add(E) と add(int, E) の 2 つの形があるので、javac は「当てはまるメソッドがない」と書く
        // 要素の型がキャプチャ（List<? extends Number> の set）なら、javac は「このメソッドには渡せない」と書く（ADR-026）
        const javac = name === 'add' ? `no suitable method found for add(${argTypes.join(',')})`
          : isCap(E) ? `method ${name} in ${ownerText(baseType(ot))} cannot be applied to given types;`
            : `incompatible types: ${argTypes[i]} cannot be converted to ${E}`;
        const why = isCap(E) ? `（${captures.get(E).wild} のリストには、何の型が入っているか分からないので、null のほかは入れられません）` : '';
        throw err(`${E} のリストに ${argTypes[i]} の値は入れられません${why}`, n.loc, javac);
      }
    };
    const indexArg = (i) => {
      if (argTypes[i] !== null && !widens(unboxType(argTypes[i]), 'int')) {
        throw err('リストの位置（添字）には int の値を使います', n.arguments[i].loc, `method ${name} in ${ownerText(baseType(ot))} cannot be applied to given types;`);
      }
    };
    switch (name) {
      case 'size': case 'indexOf': case 'lastIndexOf': case 'hashCode': return 'int';
      case 'isEmpty': case 'contains': case 'equals': return 'boolean';
      case 'addAll': if (argTypes.length === 2) indexArg(0); collAllArg(n, ot, E, argTypes, argTypes.length - 1); return 'boolean';   // addAll(コレクション)・addAll(位置, コレクション)
      case 'clear': case 'sort': return 'void';
      case 'toString': return 'String';
      case 'iterator': return `Iterator<${E}>`;
      case 'get': indexArg(0); return E;
      case 'set': indexArg(0); elemArg(1); return E;
      case 'add':
        if (argTypes.length === 2) { indexArg(0); elemArg(1); return 'void'; }
        elemArg(0);
        return 'boolean';
      case 'remove': return argTypes[0] && ['int', 'short', 'byte', 'char'].includes(argTypes[0]) ? E : 'boolean';
    }
    throw noMethod(baseType(ot), name, loc, `リスト（${baseType(ot)}）`);
  }

  /**
   * メソッドの呼び出しの戻り値の型。引数のラムダ式・メソッド参照は、呼ぶメソッドが決まってから、その引数の型で調べる
   * （fnTargets[i] に入れる先の型を置く。分からなければ null で調べる。ADR-010）
   */
  function callType(n, locals, ctx) {
    const c = n.callee;
    // Map.Entry.comparingByKey() など、Map.Entry の static メソッドにはまだ対応していない（ADR-034）
    if (c.type === 'MemberExpression' && !n.constructorCall) {
      const typeName = (o, name) => o.type === 'Identifier' && o.name === name && locals.get(name) === undefined && !fieldInScope(ctx, name) && !classes.has(name);
      const o = c.object;
      const nested = o.type === 'MemberExpression' && !o.computed && o.property.name === 'Entry' && typeName(o.object, 'Map');
      const imported = typeName(o, 'Entry') && ast.imports.some(i => /^import\s+java\.util\.Map\.(\*|Entry)\s*;/.test(i.trim()));
      if (nested || imported) throw noMethod('Entry', c.property.name, n.loc, 'Map.Entry');
    }
    // 受け手の型を引数より先に求める（stream().collect(Collectors.groupingBy(s -> …)) の s の型を、引数の中で使う。ADR-011）
    if (c.object?.anonymous) markType(c.object, 'standalone', true);
    const pre = c.type === 'MemberExpression' && c.object.type !== 'Super' && !n.constructorCall ? { ot: expr(c.object, locals, ctx) } : null;
    let actx = ctx;
    if (pre?.ot && c.property.name === 'collect' && baseType(pre.ot) === 'Stream') actx = { ...ctx, collectorElem: typeArgs(pre.ot)[0] ?? null };
    const argTypes = n.arguments.map(a => (isFn(a) ? '<lambda>' : plainType(expr(a, locals, actx))));
    n.arguments.forEach((a, i) => { markType(a, 'argType', argTypes[i]); if (n.arguments.length === 1) markType(a, 'soleArg', true); });
    const fnTargets = [];
    const r = callTypeInner(n, locals, ctx, argTypes, fnTargets, pre);
    n.arguments.forEach((a, i) => { if (isFn(a)) checkFn(a, fnTargets[i] ?? null, locals, ctx); else if (a.refine && fnTargets[i]) inferDiamond(a, fnTargets[i]); });
    // 戻り値の型が、ラムダ式の本体の型で決まるもの（map(x -> …)）は、ラムダ式を調べてから求める
    return typeof r === 'function' ? r() : r;
  }

  /**
   * 可変長引数のメソッドの候補 [{ m, paramTypes }] を、並べて渡す形で調べる（JLS 15.12.2.4）。当てはまるものを、
   * 引数ごとの型（paramTypes）と宣言の型（declared）にして返す
   */
  function varargsCands(cands, argTypes) {
    const out = [];
    for (const im of cands) {
      const ps = im.paramTypes, k = ps.length - 1;
      if (k < 0 || argTypes.length < k) continue;
      const elem = elemTypeOf(ps[k]);
      const ex = argTypes.map((_, i) => (i < k ? ps[i] : elem));
      if (ex.every((p, i) => assignable(argTypes[i], p, classes))) out.push({ ...im, paramTypes: ex, declared: ps });
    }
    return out;
  }
  /** 並べて渡す形で選んだ呼び出しに、配列にまとめる位置と要素の型の印を付ける（評価器が配列を作る） */
  function markVarargs(n, im) {
    if (im.declared) markType(n, 'varargsPack', { at: im.declared.length - 1, elem: elemTypeOf(im.declared.at(-1)) });
  }

  function callTypeInner(n, locals, ctx, argTypes, fnTargets, pre) {
    const c = n.callee;
    // new ArrayList<>() {{ add(1); }} の add は this のメソッド（外側のクラスに同じ名前があっても、こちらが先。ADR-036）
    if (c.type === 'Identifier' && !n.constructorCall) {
      const at = enclosing(ctx).find(x => (x.thisType ? hasMethod(baseType(x.thisType), c.name) : findMethods(x.cls, c.name).length));
      if (at?.thisType) {
        if (at.cls !== ctx.cls) throw err(`外側のコレクションのメソッド ${c.name} を、中の匿名クラスから呼ぶ書き方はまだ対応していません`, n.loc, `calling ${c.name} of the enclosing collection from an inner class is not supported yet`);
        asStaticMember(c, null);
      }
    }
    // import static java.lang.Math.max; の max(1, 2)。同じ名前のメソッドが自分・外側のクラスにあれば、そちら（ADR-035）
    if (c.type === 'Identifier' && !n.constructorCall && !enclosing(ctx).some(at => findMethods(at.cls, c.name).length)) {
      // enum の中の values()・valueOf(…) は、その enum の static メソッド
      const en = /^(values|valueOf)$/.test(c.name) && enclosing(ctx).find(at => at.cls.kind === 'enum');
      const from = en ? en.cls.name : staticImport(c.name, hasMethod);
      if (from) asStaticMember(c, from);
      // enum のメソッドの中の name()・ordinal() は、this のメソッド
      else if (ctx.cls.kind === 'enum' && /^(name|ordinal|compareTo)$/.test(c.name)) {
        if (ctx.isStatic) {
          throw err(`static メソッドの中から、インスタンスのメソッド ${c.name} は呼べません`, n.loc, `non-static method ${c.name}(${c.name === 'compareTo' ? 'E' : ''}) cannot be referenced from a static context`);
        }
        asStaticMember(c, null);
      }
      // 組み込みの関数型インターフェースを継いだインターフェースの default メソッドの中の apply(x) は、this のメソッド（台帳 XR-082）
      else if (!ctx.isStatic && ctx.cls.kind === 'interface' && lookupOrder(ctx.cls).some(x => x.builtin && Object.hasOwn(FUNCTIONAL, x.name)
        && (builtinAbstracts(x.name, []).some(a => a.name === c.name) || Object.hasOwn(FUNCTIONAL_DEFAULTS[x.name] ?? {}, c.name)))) {
        asStaticMember(c, null);
      }
    }
    if (n.constructorCall) return 'void';
    const userCall = (cls, name, { staticOnly = false, fromStatic = false, recv = null } = {}) => {
      const cands = findMethods(cls, name).filter(m => !staticOnly || m.static);
      if (!cands.length) {
        throw err(`メソッド ${name} が見つかりません（つづりと、どのクラスのメソッドかを確かめてください）`, c.loc, 'cannot find symbol');
      }
      // 総称クラス・総称メソッドの型パラメータを、受け手の型と呼び出しの型引数で置き換える（ADR-015）
      const owner = selfType(cls.name, cls.typeParams);
      const insts = cands.map(m => instMethod(m, recv, n, argTypes, owner));
      // メソッドの引数には、定数の縮小（char c = 97; の形）は当てはまらない（JLS 5.3）ので、式を渡さない
      let ok = insts.filter(im => !im.error && im.paramTypes.length === argTypes.length
        && im.paramTypes.every((p, i) => assignable(argTypes[i], p, classes) || polyFits(n.arguments[i], argTypes[i], p)));
      // 可変長引数を並べて渡す形（本物の 3 段目。1・2 段目で当てはまるものがないときだけ。ADR-020）
      if (!ok.length) ok = varargsCands(insts.filter(im => !im.error && im.m.varargs), argTypes);
      if (!ok.length) {
        const im = insts.find(x => x.error && x.paramTypes.length === argTypes.length);
        if (im) throw im.error();
        const m = insts[0];
        throw err(`メソッド ${name} に渡す引数の数か型が合いません（${name}(${m.paramTypes.join(', ')}) に ${argTypes.length} 個の引数（${argTypes.map(t => t ?? '?').join(', ')}）を渡しています）`,
          n.loc, `method ${name} in ${m.m.cls ? ownerOf(m.m.cls) : `class ${owner}`} cannot be applied to given types;`);
      }
      if (fromStatic && ok.every(im => !im.m.static)) {
        throw err(`static メソッドの中から、インスタンスのメソッド ${name} は呼べません`, n.loc,
          `non-static method ${name}(${ok[0].m.paramTypes.join(',')}) cannot be referenced from a static context`);
      }
      const im = mostSpecific(ok, argTypes);
      const m = im.m;
      markSignature(n, m);
      markVarargs(n, im);
      if (im.map) markType(n, 'typeArgMap', im.map);
      if (im.targetError) {
        throw err(`メソッド ${name} の戻り値（${im.ret0}）は、${n.inferTarget} の変数や引数に入れられません（型パラメータに当てはまる型がありません）`, n.loc, `incompatible types: ${im.targetError}`);
      }
      // この呼び出しが引数なら、入れる先の型は後で決まる。引数から決まらなかった型パラメータを、そのとき決め直す（ADR-032）
      if (im.map && !n.inferTarget) {
        Object.defineProperty(n, 'refine', { configurable: true, enumerable: false, value: (t, wide = false) => {
          const again = instMethod(m, recv, n, argTypes, owner, t);
          if (again.error || (again.targetError && (wide || im.unresolved.size))) return false;
          if (im.unresolved.size || !again.targetError) markType(n, 'typeArgMap', again.map);
          return true;
        } });
      }
      im.paramTypes.forEach((p, i) => {
        markUnbox(n.arguments[i], argTypes[i], p);
        if (inferDiamond(n.arguments[i], p) === false) {
          throw err(`メソッド ${name} の ${i + 1} 番目の引数（${p}）に、${n.arguments[i].callee.property?.name ?? n.arguments[i].callee.name} の戻り値は渡せません`, n.loc,
            `method ${name} in ${m.cls ? ownerOf(m.cls) : `class ${owner}`} cannot be applied to given types;`);
        }
        fnTargets[i] = p;
      });
      for (const t of m.throws ?? []) requireHandled(t, n.loc, ctx);
      return inferFromLambdas(n, im, fnTargets) ?? im.returnType;
    };
    /** Object・Throwable から継いだメソッドの型。継いでいなければ null */
    const inheritedReturn = (cls, name) => (name === 'getClass' ? 'Class' : Object.hasOwn(OBJECT_RETURNS, name) ? OBJECT_RETURNS[name]
      : cls && Object.hasOwn(THROWABLE_RETURNS, name) && isSubtypeName(cls, 'Throwable') ? THROWABLE_RETURNS[name] : null);
    /** 継いだメソッドの呼び出しの型。t は受け手の型（getClass() は Class<? extends 型引数を消した t>。JLS 4.3.2） */
    const inheritedCall = (t, name) => {
      if (name !== 'getClass') return inheritedReturn(classes.get(baseType(t)) ?? BUILTIN_CLASSES.get(baseType(t)), name);
      if (argTypes.length) throw err('getClass() は引数を受け取りません', n.loc, 'method getClass in class Object cannot be applied to given types;');
      const raw = isArrayType(t) ? t.replace(/<.*>/, '') : tvars.has(t) ? baseType(tvars.get(t) ?? 'Object') : baseType(t);
      return `Class<? extends ${raw}>`;
    };
    if (c.type === 'Identifier') {
      // 自分のクラスになければ、外側のクラスのメソッド（static の入れ子のクラスには外側のインスタンスがないので、static のものだけ）
      // 匿名クラスは、囲むクラスのインスタンスのメソッドも（ADR-028）。Object・Thread から継いだメソッドは、囲むクラスのものより先
      const fromObject = inheritedReturn(ctx.cls, c.name);
      const inherited = fromObject || (ctx.outerCtx && isSubtypeName(ctx.cls, 'Thread') && (THREAD_STATIC[c.name] || THREAD_METHODS[c.name]));
      if (inherited) markType(n, 'ownCall', true);   // 評価器も、囲むクラスまで探さない
      const at = (inherited ? [ctx] : enclosing(ctx)).find(x => findMethods(x.cls, c.name).length) ?? ctx;
      const owner = at.cls;
      if (fromObject && !findMethods(owner, c.name).length) {
        if (ctx.isStatic) {
          throw err(`static メソッドの中から、インスタンスのメソッド ${c.name} は呼べません`, n.loc,
            `non-static method ${c.name}(${OVERRIDABLE.Object[c.name] ?? ''}) cannot be referenced from a static context`);
        }
        return inheritedCall(ctx.cls.name, c.name);
      }
      // extends Thread のクラスの中の getName()・sleep(…) など：Thread のメソッド（ADR-023）
      if (!findMethods(owner, c.name).length && isSubtypeName(ctx.cls, 'Thread')) {
        if (THREAD_STATIC[c.name]) {
          const r = tableCallType(THREAD_STATIC, 'Thread', n, c.name, argTypes, c.loc);
          if (c.name === 'sleep') requireHandled('InterruptedException', n.loc, ctx);
          return r;
        }
        if (THREAD_METHODS[c.name]) {
          if (ctx.isStatic) {
            throw err(`static メソッドの中から、インスタンスのメソッド ${c.name} は呼べません`, n.loc,
              `non-static method ${c.name}(${THREAD_METHODS[c.name].params[0].join(',')}) cannot be referenced from a static context`);
          }
          const r = tableCallType(THREAD_METHODS, 'Thread', n, c.name, argTypes, c.loc);
          if (c.name === 'join') requireHandled('InterruptedException', n.loc, ctx);
          return r;
        }
      }
      // synchronized のメソッドの中の wait()・notify()（this の鍵。ADR-023 段階 2）
      if (!findMethods(owner, c.name).length && Object.hasOwn(MONITOR_METHODS, c.name)) {
        if (ctx.isStatic) {
          throw err(`static メソッドの中から、インスタンスのメソッド ${c.name} は呼べません`, n.loc,
            `non-static method ${c.name}(${MONITOR_METHODS[c.name].params[argTypes.length ? 1 : 0]?.join(',') ?? ''}) cannot be referenced from a static context`);
        }
        return throwingCall(MONITOR_METHODS, 'Object', n, c.name, argTypes, c.loc, ctx);
      }
      markType(n, 'recvType', owner.name);
      return userCall(owner, c.name, { fromStatic: at.isStatic, recv: selfType(owner.name, owner.typeParams) });
    }
    const name = c.property.name;
    if (c.object.type === 'Super' && !findMethods(ctx.cls.superClass, name).length && inheritedReturn(ctx.cls.superClass, name)) return inheritedCall(ctx.cls.name, name);
    if (c.object.type === 'Super') return ctx.cls.superClass?.builtin ? null : userCall(ctx.cls.superClass, name, { recv: superView(ctx.cls, ctx.cls.superClass, selfType(ctx.cls.name, ctx.cls.typeParams)) });
    let ot = pre ? pre.ot : expr(c.object, locals, ctx);
    while (isCap(ot)) ot = captures.get(ot).upper;   // CAP#n の値のメソッドは、上限の型のメソッド（ADR-026）
    // T の値のメソッドは、本物では型パラメータを消した型（境界。なければ Object）のメソッド
    ot = boundView(ot);   // T extends List<Integer> の値は、List<Integer> として（ADR-033）
    markType(n, 'recvType', tvars.has(ot) ? baseType(tvars.get(ot) ?? 'Object') : ot?.startsWith('class:') ? ot.slice(6) : ot);
    if (ot === null) return null;
    if (name === 'getClass' && /^(builtin|class):/.test(ot) && !findMethods(classes.get(ot.slice(6)) ?? BUILTIN_CLASSES.get('Object'), name).length) {
      throw err(`getClass() は、クラスの名前（${ot.replace(/^\w+:/, '')}）ではなく、オブジェクトに対して呼びます`, n.loc, 'non-static method getClass() cannot be referenced from a static context');
    }
    if (ot.startsWith('builtin:')) {
      const b = ot.slice(8);
      argTypes = argTypes.map(boundView);   // Collections.sort(xs) の xs が T extends List<…> の値（ADR-033）
      // Collections.sort(list, (a, b) -> …)・Collections.max(list, 比べ方)・Arrays.sort(配列, 比べ方)（ADR-010）
      if ((b === 'Collections' && /^(sort|max|min)$/.test(name)) || (b === 'Arrays' && name === 'sort')) {
        const a0 = argTypes[0];
        const E = !a0 ? null : b === 'Arrays' ? (isArrayType(a0) ? elemTypeOf(a0) : null) : typeArgs(a0)[0] ?? null;
        // 比べ方は最後の引数（Arrays.sort(配列, 始め, 終わり, 比べ方) も）
        if (argTypes.length === 2 || (b === 'Arrays' && argTypes.length === 4)) fnTargets[argTypes.length - 1] = E ? `Comparator<${E}>` : 'Comparator';
      }
      // Arrays.sort は 1〜4 個、fill は 2 個か 4 個の引数（ほかの数は当てはまる形がない）
      if (b === 'Arrays' && ((name === 'sort' && (argTypes.length < 1 || argTypes.length > 4)) || (name === 'fill' && argTypes.length !== 2 && argTypes.length !== 4))) {
        throw err(`Arrays.${name}(…) に渡す引数の数が合いません（${name === 'sort' ? '(配列)・(配列, 始め, 終わり) など' : '(配列, 値)・(配列, 始め, 終わり, 値)'}）`, n.loc,
          `no suitable method found for ${name}(${argTypes.join(',')})`);
      }
      // Collections.sort・reverse・swap は List だけ（ArrayDeque・PriorityQueue は List ではない。ADR-019）
      if (b === 'Collections' && /^(sort|reverse|swap|shuffle)$/.test(name) && argTypes[0] && COLL_SUPER[baseType(argTypes[0])] && !LIST_TYPES.has(baseType(argTypes[0]))) {
        throw err(`Collections.${name}(…) に渡せるのはリスト（List）だけです（${baseType(argTypes[0])} は List ではありません）`, n.loc, `no suitable method found for ${name}(${argTypes.join(',')})`);
      }
      // Arrays.deepToString は参照型の配列（Object[]）だけ。int[] は Arrays.toString を使う（ADR-024）
      if (b === 'Arrays' && name === 'deepToString' && argTypes.length === 1 && argTypes[0] && argTypes[0] !== 'null'
        && !(isArrayType(argTypes[0]) && !isPrimitiveType(elemTypeOf(argTypes[0])))) {
        throw err(`Arrays.deepToString(…) に渡せるのは、参照型の配列（int[][]・String[] など）だけです（${argTypes[0]} は Arrays.toString を使います）`, n.loc,
          `no suitable method found for deepToString(${argTypes[0]})`);
      }
      // Collections.shuffle(list)・shuffle(list, Random)（ADR-022）
      if (b === 'Collections' && name === 'shuffle' && (argTypes.length < 1 || argTypes.length > 2 || (argTypes.length === 2 && argTypes[1] !== null && argTypes[1] !== 'null' && argTypes[1] !== 'Random'))) {
        throw err('Collections.shuffle(…) に渡せるのは、(リスト) か (リスト, Random) です', n.loc, `no suitable method found for shuffle(${argTypes.join(',')})`);
      }
      // Thread.sleep(ミリ秒)・Thread.currentThread()（ADR-023）。sleep は検査例外 InterruptedException を投げうる
      if (b === 'Thread') {
        const r = tableCallType(THREAD_STATIC, 'Thread', n, name, argTypes, c.loc);
        if (name === 'sleep') requireHandled('InterruptedException', n.loc, ctx);
        return r;
      }
      // Executors.newFixedThreadPool(上限)・newSingleThreadExecutor()（ADR-023 段階 2）
      if (b === 'Objects') {
        if (name === 'hash') {
          if (argTypes.length === 1 && argTypes[0] === 'null') throw err('Objects.hash(null) はまだ対応していません（null を 1 つ渡すなら Objects.hash((Object) null) と書きます）', n.loc, 'Objects.hash(null) is not supported yet');
          return 'int';
        }
        if (name === 'equals' && argTypes.length === 1) {
          throw err('Objects.equals(…) には、比べる 2 つの値を渡します', n.loc, 'non-static method equals(Object) cannot be referenced from a static context');
        }
        if (name === 'requireNonNull' && argTypes[1] === '<lambda>') fnTargets[1] = 'Supplier<String>';
        const r = tableCallType(OBJECTS_STATIC, 'Objects', n, name, argTypes.map((t, i) => (i === 1 && t === '<lambda>' && name === 'requireNonNull' ? null : t)), c.loc);
        return r === 'Object' ? (argTypes[0] === 'null' ? argTypes[1] ?? 'Object' : boxType(argTypes[0] ?? 'Object')) : r;
      }
      if (isTimeType(b, classes)) {   // LocalDate.of(2026, 12, 29)（ADR-038）
        if (!Object.hasOwn(TIME[b].statics, name) && timeMethod(b, name)) {
          throw err(`${name} は、クラスの名前（${b}）ではなく、${b} の値に対して呼びます`, n.loc, `non-static method ${name}(${timeMethod(b, name).params[0].join(',')}) cannot be referenced from a static context`);
        }
        return timeCallType(TIME[b].statics, b, n, name, argTypes, c.loc);
      }
      if (b === 'Executors') return tableCallType(EXECUTORS_STATIC, 'Executors', n, name, argTypes, c.loc);
      // Math：引数の数と型を確かめ、ラッパー型は取り出す（null なら例外）。CAP#n の値は上限の型として見る（ADR-026）
      if (b === 'Math' && Object.hasOwn(MATH_METHODS, name)) {
        const ts = argTypes.map(t => { while (isCap(t)) t = captures.get(t).upper; return t === 'null' ? '<null>' : t; });
        tableCallType(MATH_METHODS, 'Math', n, name, ts, c.loc);
        const form = MATH_METHODS[name].params[mathForm(MATH_METHODS[name], ts)];
        ts.forEach((t, i) => markUnbox(n.arguments[i], t, form[i]));
        return mathReturn(MATH_METHODS[name], ts);
      }
      const ws = WRAPPER_STATIC[b];
      if (ws && Object.hasOwn(ws, name)) {
        const ts = argTypes.map(t => { while (isCap(t)) t = captures.get(t).upper; return t; });
        tableCallType(ws, b, n, name, ts, c.loc);
        const form = ws[name].params.find(ps => ps.length === ts.length && ps.every((p, i) => isPrimitiveType(p) && ts[i] !== null && ts[i] !== 'null' && widens(unboxType(ts[i]), p)));
        form?.forEach((p, i) => markUnbox(n.arguments[i], ts[i], p));
      }
      if (b === 'Comparator') fnTargets.fill(null, 0, argTypes.length);
      if (b === 'Collectors') return collectorType(n, name, argTypes, fnTargets, ctx.collectorElem ?? null);
      const r = Object.hasOwn(STATIC_RETURNS[b] ?? {}, name) ? STATIC_RETURNS[b][name] : null;   // JS の valueOf・toString を拾わない
      const t = typeof r === 'function' ? r(argTypes) : r ?? null;
      return n.inferTarget && polyFits(n, t, n.inferTarget) ? `${baseType(t)}<${typeArgs(n.inferTarget)[0]}>` : t;
    }
    if (ot.startsWith('class:')) {
      const cls = classes.get(ot.slice(6));
      // enum の values()・valueOf(String)（ADR-008）
      if (cls?.kind === 'enum' && !findMethods(cls, name).some(m => m.static)) {
        if (name === 'values') return `${cls.name}[]`;
        if (name === 'valueOf') return cls.name;
      }
      return cls ? userCall(cls, name, { staticOnly: true }) : null;
    }
    // getClass()（Object の final のメソッド。どの参照型の値でも。ADR-029）
    if (name === 'getClass' && !isPrimitiveType(ot)) return inheritedCall(ot, name);
    if (baseType(ot) === 'Class' && !classes.has('Class') && !Object.hasOwn(MONITOR_METHODS, name)) return tableCallType(CLASS_METHODS, 'Class', n, name, argTypes, c.loc);
    // wait・notify・notifyAll（Object の final のメソッド。どの参照型の値でも。ADR-023 段階 2）
    if (Object.hasOwn(MONITOR_METHODS, name) && !isPrimitiveType(ot)) return throwingCall(MONITOR_METHODS, 'Object', n, name, argTypes, c.loc, ctx);
    if (ot === 'PrintStream') return 'void';
    if (ot === 'Scanner') {
      if (!(name in SCANNER_METHODS)) throw noMethod('Scanner', name, c.loc);
      return SCANNER_METHODS[name];
    }
    if (isTimeType(ot, classes)) return timeCallType(TIME[ot].methods, ot, n, name, argTypes, c.loc);   // ADR-038
    if (isBigType(ot, classes)) {   // ADR-037
      const r = tableCallType(BIGINTEGER_METHODS, 'BigInteger', n, name, argTypes, c.loc);
      const form = BIGINTEGER_METHODS[name]?.params.find(ps => ps.length === argTypes.length);
      form?.forEach((p, i) => markUnbox(n.arguments[i], argTypes[i], p));
      markType(n, 'libParams', form ?? []);
      return r;
    }
    if (ot === 'Random' && !classes.has('Random')) return randomCallType(n, name, argTypes, c.loc);
    if (ot === 'String') return Object.hasOwn(STRING_METHODS, name) ? STRING_METHODS[name] : null;
    if (STREAM_TYPES.has(baseType(ot)) && !classes.has(baseType(ot))) return streamCallType(n, name, ot, argTypes, fnTargets, c.loc);
    // コレクションの、ラムダ式を受け取るメソッド（ADR-010）
    const lam = lambdaMethodType(n, ot, name, argTypes, fnTargets);
    if (lam !== undefined) return lam;
    if (QUEUE_TYPES.has(baseType(ot)) || QUEUE_CLASSES.has(baseType(ot))) {
      const q = queueCallType(n, name, ot, argTypes, c.loc);
      if (q !== undefined) return q;
    }
    if (LIST_TYPES.has(baseType(ot))) return listCallType(n, name, ot, argTypes, c.loc);
    if (SET_TYPES.has(baseType(ot))) return setCallType(n, name, ot, argTypes, c.loc);
    if (MAP_TYPES.has(baseType(ot))) return mapCallType(n, name, ot, argTypes, c.loc);
    // java.util.function のインターフェース・Comparator の値のメソッド（f.apply(3)・cmp.reversed()）
    const fb = baseType(ot);
    if (FUNCTIONAL[fb] && !classes.has(fb)) {
      const fd = fiDescriptor(ot, classes);
      if (name === fd.name) {
        if (argTypes.length !== fd.params.length) {
          throw err(`${fb} の ${name} に渡す引数の数が合いません（${fd.params.length} 個）`, n.loc, `method ${name} in interface ${fb}${typeArgs(ot).length ? `<${typeArgs(ot).map((_, i) => 'TUR'[i]).join(',')}>` : ''} cannot be applied to given types;`);
        }
        fd.params.forEach((p, i) => { if (p && !assignable(argTypes[i], p, classes)) throw incompatible(argTypes[i], p, n.arguments[i].loc); markUnbox(n.arguments[i], argTypes[i], p); });
        return fd.ret;
      }
      const dflt = FUNCTIONAL_DEFAULTS[fb];
      if (dflt && name in dflt) {
        if (dflt[name] === 'self' && /^(and|or)$/.test(name)) fnTargets[0] = ot;
        return dflt[name] === 'self' ? ot : null;
      }
      if (hasMethod(fb, name)) throw noMethod(fb, name, c.loc);
      throw err(`${fb} に ${name}(…) はありません（${fb} の値で呼べるのは ${fd.name}(…) です）`, c.loc, 'cannot find symbol');
    }
    if (ENTRY_TYPES.has(baseType(ot)) && !classes.has(baseType(ot))) return entryCallType(name, ot, argTypes, c.loc);
    if (baseType(ot) === 'Iterator' && !classes.has('Iterator')) return iteratorCallType(name, ot, c.loc);
    if (baseType(ot) === 'Iterable' && !classes.has('Iterable')) {
      const E = typeArgs(ot)[0] ?? 'Object';
      if (name === 'iterator') return `Iterator<${E}>`;
      if (name === 'forEach' && argTypes.length === 1) { fnTargets[0] = `Consumer<${E}>`; return 'void'; }
    }
    if (ot === 'StringBuilder') {
      if (!(name in SB_METHODS)) throw noMethod('StringBuilder', name, c.loc);
      return SB_METHODS[name];
    }
    if (ot === 'Number') {
      if (!(name in NUMBER_METHODS)) throw noMethod('Number', name, c.loc);
      return NUMBER_METHODS[name];
    }
    if (BOXES[ot]) {
      if (!(name in WRAPPER_METHODS)) throw noMethod(ot, name, c.loc);
      return WRAPPER_METHODS[name];
    }
    if (isPrimitiveType(ot)) throw err(`${ot} の値にはメソッドがありません（${name}(…) は呼べません）`, c.loc, `${ot} cannot be dereferenced`);
    if (tvars.has(ot)) {
      // 境界が自作のクラス・インターフェース（T extends Animal）なら、そのメソッド
      const b = tvars.get(ot), bcls = b && classes.get(baseType(b));
      if (bcls && findMethods(bcls, name).length) return userCall(bcls, name, { recv: b });
      return tvarCallType(n, ot, name, argTypes, c.loc);
    }
    const cls = classes.get(baseType(ot));
    if (cls && findMethods(cls, name).length) return userCall(cls, name, { recv: ot });
    // 組み込みの関数型インターフェースを継いだ自作のインターフェース（R<F> extends Function<R<F>, F>）の値は、そのインターフェースとして呼ぶ（台帳 XR-082）
    if (cls && !pre?.viaBuiltin) {
      const k = lookupOrder(cls).find(x => x.builtin && Object.hasOwn(FUNCTIONAL, x.name)
        && (builtinAbstracts(x.name, []).some(a => a.name === name) || Object.hasOwn(FUNCTIONAL_DEFAULTS[x.name] ?? {}, name)));
      if (k) {
        const args = superTypeArgs(cls, k.name, ot) ?? [];
        return callTypeInner(n, locals, ctx, argTypes, fnTargets, { ...pre, ot: args.length ? `${k.name}<${args.join(',')}>` : k.name, viaBuiltin: true });
      }
    }
    if (cls?.kind === 'enum' && ENUM_METHODS[name]) return ENUM_METHODS[name];
    // Thread と、extends Thread のクラスの start・join など（ADR-023）。join は検査例外 InterruptedException を投げうる
    // equals・hashCode・toString は Object のもの（下の受け皿へ）
    if ((ot === 'Thread' && !cls && !['equals', 'hashCode', 'toString'].includes(name)) || (cls && isSubtypeName(cls, 'Thread') && THREAD_METHODS[name])) {
      const r = tableCallType(THREAD_METHODS, 'Thread', n, name, argTypes, c.loc);
      if (name === 'join') requireHandled('InterruptedException', n.loc, ctx);
      return r;
    }
    if (ot === 'AtomicInteger' && !cls) return tableCallType(ATOMIC_METHODS, 'AtomicInteger', n, name, argTypes, c.loc);
    if (!cls) {
      const r = concurrentCallType(n, ot, name, argTypes, fnTargets, c.loc, ctx);
      if (r !== undefined) return r;
    }
    // Iterable の forEach・Iterator の remove（書いていなければ既定のメソッド。ADR-021）
    const ie = iterableElem(ot, classes);
    if (name === 'forEach' && ie !== undefined && argTypes.length === 1) { fnTargets[0] = `Consumer<${boxType(ie)}>`; return 'void'; }
    if (cls && name === 'remove' && argTypes.length === 0 && isSubtypeName(cls, 'Iterator')) return 'void';
    if (name === 'getMessage' && !argTypes.length && isSubtypeName(cls ?? BUILTIN_CLASSES.get(baseType(ot)), 'Throwable')) return 'String';
    if (ot === 'Object' && !OBJECT_RETURNS[name]) {
      throw err(`Object の変数からは、メソッド ${name} は呼べません（変数の型を、そのメソッドを持つクラスか var にします）`, c.loc, 'cannot find symbol');
    }
    return null;
  }

  /**
   * 型パラメータの値の型 t を、境界の型として見る（T extends List<Integer> なら List<Integer>。ADR-033）。境界が組み込みの型のときだけ：
   * 自作のクラス・Comparable・境界なしは、そのまま（userCall・tvarCallType が見る）
   */
  function boundView(t) {
    let v = t;
    for (let k = 0; k < 20 && typeof v === 'string' && tvars.has(v); k++) {
      const b = tvars.get(v);
      if (!b || classes.has(baseType(b)) || baseType(b) === 'Comparable') return v === t || tvars.has(v) ? v : t;
      v = b;
    }
    return v === t ? t : captureType(v, classes);
  }

  /**
   * 型パラメータの値（T a）のメソッド（ADR-015）。使えるのは境界の型のメソッド（T extends Comparable<T> なら compareTo）と、
   * Object のメソッド（equals・hashCode・toString）だけ
   */
  function tvarCallType(n, ot, name, argTypes, loc) {
    const b = tvars.get(ot);
    if (b && baseType(b) === 'Comparable' && name === 'compareTo') {
      const want0 = typeArgs(b)[0], w = wildOf(want0);
      // Comparable<? super T> の compareTo には T を渡せる（キャプチャの下限。ADR-026）
      const want = w ? (w.kind === 'super' ? w.bound : 'null') : want0;
      // javac は Comparable の型パラメータ T を、同じ名前の型パラメータと区別して T#2 と書く
      const javac = `method compareTo in interface Comparable<${ot === 'T' ? 'T#2' : 'T'}> cannot be applied to given types;`;
      if (argTypes.length !== 1 || (want && !assignable(argTypes[0], want, classes))) {
        throw err(`${ot} の compareTo に渡せるのは ${want ?? ot} の値 1 つです（${argTypes.map(t => t ?? '?').join(', ') || '引数なし'} を渡しています）`, n.loc, javac);
      }
      return 'int';
    }
    const OBJECT_METHODS = { equals: 'boolean', hashCode: 'int', toString: 'String' };
    if (name in OBJECT_METHODS) return OBJECT_METHODS[name];
    throw err(`型パラメータ ${ot} の値には ${name}(…) はありません（使えるのは ${b ? `${b} と ` : ''}Object のメソッドだけです）`, loc, 'cannot find symbol');
  }


  /**
   * 総称クラスの new（ADR-015）。型引数は、書いたもの（new Box<String>(…)）、<> なら代入先の型（Box<String> b = new Box<>(…)）、
   * 代入先から決まらなければコンストラクタに渡した値の型（var b = new Box<>(3) は Box<Integer>）。生の型（new Box(…)）は消去の型。
   * 式の型（Box<String>）と型引数の表を、評価器のための印にする（値の見出し・コンストラクタのフレームの名前）
   */
  function newGeneric(n, cls, argTypes, checkFnArgs, ctx) {
    const name = cls.name, tps = cls.typeParams;
    const owner = selfType(name, tps);
    const diamond = !!n.genericType?.endsWith('<>');
    const written = typeArgs(n.genericType ?? '');
    const ctors = cls.ctors.length ? cls.ctors : [{ paramTypes: [], throws: [], implicit: true }];
    let map = null;
    if (written.length) map = classTypeMap(tps, n.genericType);
    else if (diamond && n.typeArgs?.length === tps.length) map = classTypeMap(tps, `${name}<${n.typeArgs.join(',')}>`);
    else if (diamond) {
      // 代入先から決まらない <>：コンストラクタの引数から（引数の数が合うものの最初）
      const vars = new Set(tps.map(tp => tp.name));
      const c = ctors.find(k => k.paramTypes.length === argTypes.length);
      const found = {};
      c?.paramTypes.forEach((p, i) => unify(p, argTypes[i], vars, found));
      map = {};
      for (const tp of tps) {
        const r = resolveVar(found[tp.name]);
        map[tp.name] = r.type && !r.prim ? r.type : erasureOf(tp);
      }
    } else map = classTypeMap(tps, name);   // 生の型
    const type = written.length || diamond ? `${name}<${tps.map(tp => map[tp.name]).join(',')}>` : name;
    const inst = ctors.map(k => ({ k, paramTypes: k.paramTypes.map(p => substType(p, map)) }));
    const ok = inst.filter(x => x.paramTypes.length === argTypes.length && x.paramTypes.every((p, i) => assignable(argTypes[i], p, classes)));
    if (!ok.length) {
      if (diamond && n.typeArgs?.length) {
        throw err(`new ${name}<>(…) の型引数が決まりません（代入先は ${owner.replace(/<.*/, '')}<${n.typeArgs.join(', ')}>、渡した値は ${argTypes.map(t => t ?? '?').join(', ') || 'なし'}）`, n.loc,
          `incompatible types: cannot infer type arguments for ${name}<>`);
      }
      if (!cls.ctors.length) throw err(`クラス ${name} のコンストラクタは引数を受け取りません`, n.loc, `constructor ${name} in ${classWord(cls)} ${owner} cannot be applied to given types;`);
      throw err(`クラス ${name} のコンストラクタに渡す引数の数か型が合いません`, n.loc, `constructor ${name} in ${classWord(cls)} ${owner} cannot be applied to given types;`);
    }
    const c = mostSpecific(ok, argTypes);
    if (!c.k.implicit) {
      markSignature(n, c.k);
      for (const t of c.k.throws ?? []) requireHandled(t, n.loc, ctx);
    }
    c.paramTypes.forEach((p, i) => { markUnbox(n.arguments[i], argTypes[i], p); inferDiamond(n.arguments[i], p); });
    checkFnArgs(c.paramTypes);
    markType(n, 'objType', type);
    markType(n, 'typeArgMap', map);
    return type;
  }

  /** new Thread(…) の引数（ADR-023） */
  function checkThreadArgs(n, argTypes, checkFnArgs) {
    checkFnArgs(['Runnable', 'String']);
    const forms = [[], ['Runnable'], ['Runnable', 'String'], ['String']];
    const ok = forms.some(ps => ps.length === argTypes.length && ps.every((p, i) => assignable(argTypes[i], p, classes)));
    if (!ok) {
      throw err('Thread を作るときに渡せるのは、()・(実行する処理)・(実行する処理, 名前)・(名前) のどれかです', n.loc,
        `no suitable constructor found for Thread(${argTypes.map(t => (t === '<lambda>' ? 'Runnable' : t)).join(',')})`);
    }
  }

  /** 総称でない自作のクラスの new の引数を調べ、呼ぶコンストラクタを選ぶ。型（クラスの名前）を返す */
  function checkNewArgs(n, cls, argTypes, checkFnArgs, ctx) {
    const name = cls.name;
    if (cls.ctors.length === 0 && argTypes.length) {
      throw err(`クラス ${name} のコンストラクタは引数を受け取りません`, n.loc, `constructor ${name} in ${classWord(cls)} ${name} cannot be applied to given types;`);
    }
    let okCtors = cls.ctors.filter(m => m.paramTypes.length === argTypes.length
      && m.paramTypes.every((p, i) => assignable(argTypes[i], p, classes)));
    if (!okCtors.length) okCtors = varargsCands(cls.ctors.filter(m => m.varargs).map(m => ({ m, paramTypes: m.paramTypes })), argTypes).map(x => ({ ...x.m, paramTypes: x.paramTypes, declared: x.declared }));
    if (cls.ctors.length && !okCtors.length) {
      throw err(`クラス ${name} のコンストラクタに渡す引数の数か型が合いません`, n.loc, `constructor ${name} in ${classWord(cls)} ${name} cannot be applied to given types;`);
    }
    if (okCtors.length) {
      const c = mostSpecific(okCtors, argTypes);
      markSignature(n, c.declared ? { paramTypes: c.declared } : c);
      markVarargs(n, c);
      checkFnArgs(c.paramTypes);
      for (const t of c.throws ?? []) requireHandled(t, n.loc, ctx);
    }
    checkFnArgs();
    return name;
  }

  /** 式の型。ワイルドカードの型引数はキャプチャする（ADR-026） */
  function expr(n, locals, ctx) {
    return captureType(exprRaw(n, locals, ctx), classes);
  }
  function exprRaw(n, locals, ctx) {
    if (!n) return null;
    switch (n.type) {
      case 'Literal':
        if (n.jtype === 'float') throw err('float はまだ対応していません（小数は double を使います）', n.loc, 'float is not supported yet');
        if (n.jtype === 'Class') return classLiteralType(n);
        return n.jtype;
      case 'Identifier': {
        const from = !locals.find(n.name) && !fieldInScope(ctx, n.name) && staticImport(n.name, hasField);
        if (from) { asStaticMember(n, from); return expr(n, locals, ctx); }   // import static java.lang.Math.PI; の PI（ADR-035）
        return nameType(n.name, locals, ctx, n.loc);
      }
      case 'ThisExpression':
      {
        const { cls, thisType } = thisInScope(n, ctx);
        if (thisType) return thisType;
        return selfType(cls.name, cls.typeParams);   // 総称クラスの中では Box<T>（ADR-015）
      }
      case 'BinaryExpression': {
        // T extends Integer の値も計算できる（T extends String の値の + は、javac も誤りにする。ADR-033）
        const a0 = boxView(expr(n.left, locals, ctx)), b0 = boxView(expr(n.right, locals, ctx));
        const op = n.operator;
        if (op === '+' && (a0 === 'String' || b0 === 'String')) { markType(n, 'concat', true); return 'String'; }   // 文字列の変数が null でも連結（null1）
        // == と != は、両方がラッパー型なら参照の比較、片方だけならアンボクシングして値の比較（ADR-007）
        const both = BOXES[a0] && BOXES[b0];
        const a = (op === '==' || op === '!=') && both ? a0 : unboxType(a0), b = (op === '==' || op === '!=') && both ? b0 : unboxType(b0);
        if ((op === '==' || op === '!=') && both) markType(n, 'boxedCompare', a0);
        // 片方が文字列の + は toString なので取り出さない。それ以外のラッパー型は取り出して計算する
        // == と != は、もう片方がプリミティブ型のときだけ取り出す（x == null は参照の比較）
        const eq = op === '==' || op === '!=';
        if (!both && !(op === '+' && (a0 === 'String' || b0 === 'String'))) {
          if (!eq || isPrimitiveType(b0)) markUnbox(n.left, a0, a);
          if (!eq || isPrimitiveType(a0)) markUnbox(n.right, b0, b);
        }
        if (eq) checkComparable(n, a0, b0);
        if (['==', '!=', '<', '>', '<=', '>='].includes(op)) {
          if (op !== '==' && op !== '!=' && a !== null && b !== null && (!isNumericType(a) || !isNumericType(b))) {
            throw err(`「${op}」で比べられるのは数どうしだけです（${a} と ${b}）`, n.loc, `bad operand types for binary operator '${op}'`);
          }
          return 'boolean';
        }
        if (a === null || b === null) return null;
        if ((op === '&' || op === '|' || op === '^') && a === 'boolean' && b === 'boolean') return 'boolean';
        if (!isNumericType(a) || !isNumericType(b)) {
          throw err(`演算子「${op}」は ${a} と ${b} の組み合わせには使えません`, n.loc, `bad operand types for binary operator '${op}'`);
        }
        if (op === '<<' || op === '>>' || op === '>>>') return promote(a, 'int');
        return promote(a, b);
      }
      case 'LogicalExpression': cond(n.left, locals, ctx); cond(n.right, locals, ctx); return 'boolean';
      case 'UnaryExpression': {
        const t0 = boxView(boundView(expr(n.argument, locals, ctx)));
        const t = unboxType(t0);
        markUnbox(n.argument, t0, t);
        if (n.operator === '!') { if (t !== null && t !== 'boolean') throw err('「!」は boolean の値に使います', n.loc, `bad operand type ${t} for unary operator '!'`); return 'boolean'; }
        return t === null ? null : promote(t, 'int');
      }
      case 'UpdateExpression': {
        const t = expr(n.argument, locals, ctx);
        requireAssignable(n.argument, locals, ctx, true);
        if (t !== null && !isNumericType(unboxType(t))) throw err(`「${n.operator}」は数の変数に使います`, n.loc, `bad operand type ${t} for unary operator '${n.operator}'`);
        return t;
      }
      case 'AssignmentExpression': {
        const lt = exprRaw(n.left, locals, ctx);   // 入れる先は、宣言した型（キャプチャしない）
        requireAssignable(n.left, locals, ctx, n.operator !== '=');
        if (n.operator === '=') inferDiamond(n.right, lt);
        const rt = exprT(n.right, lt, locals, ctx);
        if (n.operator === '=' && !assignable(rt, lt, classes, n.right)) throw incompatibleValue(rt, lt, n.right);
        if (n.operator === '=') markUnbox(n.right, rt, lt);
        else if (lt === 'String') { if (n.operator === '+=') markType(n, 'concat', true); }
        else markUnbox(n.right, rt, 'int');
        return lt;
      }
      case 'ConditionalExpression': {
        cond(n.test, locals, ctx);
        const a = expr(n.consequent, locals, ctx), b = expr(n.alternate, locals, ctx);
        // 結果の型（JLS 15.25 の簡略版）。評価器が、選ばれた側の値をこの型に変換する（true ? 1 : 2.0 は 1.0）
        const mark = (t) => { Object.defineProperty(n, 'resultType', { value: t, enumerable: false, configurable: true }); return t; };
        if (a === b) return a;
        if (a && b && isNumericType(a) && isNumericType(b)) {
          // char と、char に収まる int の定数 → char（false ? 'a' : 98 は 'b'）
          for (const [narrow, other, node] of [[a, b, n.alternate], [b, a, n.consequent]]) {
            const c = constIntValue(node);
            const range = { byte: [-128, 127], short: [-32768, 32767], char: [0, 65535] }[narrow];
            if (range && other === 'int' && c !== null && c >= range[0] && c <= range[1]) return mark(narrow);
          }
          return mark(promote(a, b));
        }
        if (a === 'null') return b;
        if (b === 'null') return a;
        // 参照の型どうし：片方がもう片方に渡せるなら、広い方の型（d : a は Animal）
        if (a && b && !isPrimitiveType(a) && !isPrimitiveType(b)) {
          if (assignable(a, b, classes)) return b;
          if (assignable(b, a, classes)) return a;
        }
        return null;
      }
      case 'SequenceExpression': { let t = null; for (const e of n.expressions) t = expr(e, locals, ctx); return t; }
      case 'CallExpression': return callType(n, locals, ctx);
      case 'MemberExpression': {
        if (n.computed) {
          const at = expr(n.object, locals, ctx);
          markType(n, 'objType', at);
          const it = expr(n.property, locals, ctx);
          if (it !== null && !widens(unboxType(it), 'int')) throw err('配列の添字には int の値を使います', n.property.loc, `incompatible types: ${it} cannot be converted to int`);
          if (at === null) return null;
          if (!isArrayType(at)) throw err(`${at} は配列ではないので [ ] は使えません`, n.loc, `array required, but ${at} found`);
          return elemTypeOf(at);
        }
        const name = n.property.name;
        if (n.object.type === 'Super') return instFieldType(ctx.cls.superClass, name, superView(ctx.cls, ctx.cls.superClass, selfType(ctx.cls.name, ctx.cls.typeParams)));
        let ot = expr(n.object, locals, ctx);
        while (isCap(ot)) ot = captures.get(ot).upper;
        markType(n, 'objType', ot);
        if (ot === null) return null;
        if (isArrayType(ot)) {
          if (name === 'length') return 'int';
          throw err(`配列に ${name} はありません（長さは length）`, n.loc, 'cannot find symbol');
        }
        if (COLL_SUPER[baseType(ot)] !== undefined) {
          if (!LIST_TYPES.has(baseType(ot))) throw err(`${baseType(ot)} に ${name} はありません${name === 'length' ? '（要素の数は size() で調べます）' : ''}`, n.loc, 'cannot find symbol');
          throw err(`リストに ${name} はありません${name === 'length' ? '（リストの長さは size() で調べます）' : ''}`, n.loc, 'cannot find symbol');
        }
        if (ot.startsWith('builtin:')) return STATIC_FIELDS[ot.slice(8)]?.[name] ?? null;
        if (ot.startsWith('class:')) {
          const cls = classes.get(ot.slice(6));
          if (!cls) return null;
          const sf = findStaticField(cls, name);
          if (!sf) throw err(`クラス ${cls.name} に static フィールド ${name} はありません`, n.loc, 'cannot find symbol');
          return sf.field.type;
        }
        if (ot === 'String') {
          if (name === 'length') throw err('文字列の長さは length() で調べます（( ) が必要です）', n.loc, 'cannot find symbol');
          return null;
        }
        if (isPrimitiveType(ot)) throw err(`${ot} の値にはフィールドがありません`, n.loc, `${ot} cannot be dereferenced`);
        // Object の変数からは、中が匿名クラスでも、そのクラスで足したフィールドは読めない（ADR-028）
        if (ot === 'Object') throw err(`Object の変数からは、フィールド ${name} は使えません（変数の型を、そのフィールドを持つクラスか var にします）`, n.loc, 'cannot find symbol');
        if (isTimeType(ot, classes)) {   // a.year（本物では private。ADR-038）
          const getter = TIME[ot].hidden?.[name];
          throw getter ? err(`${ot} の ${name} は直接は読めません（${getter}() を使います）`, n.loc, `${name} has private access in ${ot}`) : err(`${ot} に ${name} はありません（つづりを確かめてください）`, n.loc, 'cannot find symbol');
        }
        const cls = classes.get(baseType(ot));
        if (!cls) return null;
        const f = instanceFields(cls).find(x => x.name === name) ?? findStaticField(cls, name)?.field;
        if (!f) throw err(`クラス ${cls.name} にフィールド ${name} はありません`, n.loc, 'cannot find symbol');
        // 総称クラスのフィールド（Box<String> の T value は String。ADR-015）
        return f.static ? f.type : instFieldType(cls, name, ot);
      }
      case 'NewExpression': {
        if (n.anonymous) return anonymousNew(n, locals, ctx);   // 匿名クラス（ADR-028）
        if (n.initBlocks && !inInit.has(n)) {
          inInit.add(n);
          try { return checkInitBlocks(n, expr(n, locals, ctx), locals, ctx); } finally { inInit.delete(n); }
        }
        const name = n.callee.name;
        knownType(n.genericType ?? name, n.callee.loc);
        const argTypes = n.arguments.map(a => (isFn(a) ? '<lambda>' : plainType(expr(a, locals, ctx))));
        const checkFnArgs = (ps = []) => n.arguments.forEach((a, i) => { if (isFn(a)) checkFn(a, ps[i] ?? null, locals, ctx); });
        // ArrayList（型引数つき）・StringBuilder（ADR-007）。要素の型の印は、評価器が表示（ArrayList<Integer>）に使う
        if (name === 'ArrayList' && !classes.has(name)) {
          const e = typeArgs(n.genericType ?? '')[0];
          if (e) markType(n, 'elemType', e);
          if (argTypes.length === 1) checkCopyElems(n, name, boundView(argTypes[0]));
          return diamondFromArg(n, argTypes, false) ?? n.genericType ?? 'ArrayList';
        }
        if (name === 'StringBuilder' && !classes.has(name)) return 'StringBuilder';
        // Queue・Deque（new できない）と LinkedList・Stack・ArrayDeque・PriorityQueue（ADR-019）
        if ((name === 'Queue' || name === 'Deque') && !classes.has(name)) {
          throw err(`インターフェース ${name} は new で作れません（${name === 'Queue' ? 'LinkedList・ArrayDeque・PriorityQueue' : 'ArrayDeque・LinkedList'} などを new します）`, n.loc, `${name} is abstract; cannot be instantiated`);
        }
        if (QUEUE_CLASSES.has(name) && !classes.has(name)) {
          const ta = typeArgs(n.genericType ?? '');
          if (ta[0]) markType(n, 'elemType', ta[0]);
          checkQueueCtor(n, name, argTypes);
          if (argTypes.length === 1) checkCopyElems(n, name, boundView(argTypes[0]));
          const E = ta[0] ?? n.typeArgs?.[0] ?? null;
          checkFnArgs([E ? `Comparator<${E}>` : 'Comparator', E ? `Comparator<${E}>` : 'Comparator']);
          return diamondFromArg(n, argTypes, false) ?? n.genericType ?? name;
        }
        // HashMap・HashSet など（ADR-009）。型引数（<> は代入先から決めた印）を、評価器が表示（HashMap<String, Integer>）に使う
        if ((MAP_TYPES.has(name) || SET_TYPES.has(name)) && !classes.has(name)) {
          if (name === 'Map' || name === 'Set' || name === 'Collection') {
            throw err(`インターフェース ${name} は new で作れません（Hash${name === 'Collection' ? 'Set' : name} などを new します）`, n.loc, `${name} is abstract; cannot be instantiated`);
          }
          const ta = typeArgs(n.genericType ?? '');
          if (ta.length) markType(n, 'typeArgs', ta);
          checkCollectionCtor(n, name, argTypes);
          if (argTypes.length === 1) checkCopyElems(n, name, boundView(argTypes[0]));
          // new TreeMap<>(比べ方)・new TreeSet<>((a, b) -> b - a)（ADR-010）
          const K = ta[0] ?? n.typeArgs?.[0] ?? null;
          checkFnArgs([K ? `Comparator<${K}>` : 'Comparator']);
          return diamondFromArg(n, argTypes, MAP_TYPES.has(name)) ?? n.genericType ?? name;
        }
        // new Scanner(System.in)・new Scanner(文字列)（ADR-005・追記）
        if (name === 'Scanner' && !classes.has(name)) {
          if (argTypes.length === 1 && argTypes[0] === 'null') {
            throw err('new Scanner(null) は、System.in と文字列のどちらの形か決まりません', n.loc, 'reference to Scanner is ambiguous');
          }
          if (!(argTypes.length === 1 && (argTypes[0] === null || argTypes[0] === 'String' || argTypes[0] === 'InputStream'))) {
            throw err('Scanner を作るときに渡せるのは、System.in か文字列（String）の 1 つだけです', n.loc,
              `no suitable constructor found for Scanner(${argTypes.length ? argTypes.join(',') : 'no arguments'})`);
          }
          return 'Scanner';
        }
        // new Thread(ラムダ式・Runnable[, 名前])・new Thread(名前)・new AtomicInteger([初めの値])（ADR-023）
        if (name === 'Thread' && !classes.has(name)) {
          checkThreadArgs(n, argTypes, checkFnArgs);
          return 'Thread';
        }
        if (name === 'AtomicInteger' && !classes.has(name)) {
          if (!(argTypes.length === 0 || (argTypes.length === 1 && (argTypes[0] === null || widens(unboxType(argTypes[0]), 'int'))))) {
            throw err('AtomicInteger を作るときに渡せるのは、初めの値（int）だけです', n.loc, `no suitable constructor found for AtomicInteger(${argTypes.join(',')})`);
          }
          return 'AtomicInteger';
        }
        // 段階 2（ADR-023 追記）：new CountDownLatch(数)・new ReentrantLock([公平か])。ExecutorService などのインターフェースは new できない
        if (name === 'CountDownLatch' && !classes.has(name)) {
          if (!(argTypes.length === 1 && (argTypes[0] === null || widens(unboxType(argTypes[0]), 'int')))) {
            throw err('CountDownLatch を作るときに渡せるのは、数（int）1 つだけです', n.loc, 'constructor CountDownLatch in class CountDownLatch cannot be applied to given types;');
          }
          return 'CountDownLatch';
        }
        if (name === 'ReentrantLock' && !classes.has(name)) {
          if (!(argTypes.length === 0 || (argTypes.length === 1 && (argTypes[0] === null || unboxType(argTypes[0]) === 'boolean')))) {
            throw err('ReentrantLock を作るときに渡せるのは、なし か 公平にするか（boolean）だけです', n.loc, `no suitable constructor found for ReentrantLock(${argTypes.join(',')})`);
          }
          return 'ReentrantLock';
        }
        if (/^(ExecutorService|Future|Callable|Lock)$/.test(name) && !classes.has(name)) {
          throw err(`インターフェース ${name} は new で作れません（${name === 'ExecutorService' ? 'Executors.newFixedThreadPool(…) で作ります' : name === 'Lock' ? 'ReentrantLock を new します' : '実装したクラスを new します'}）`, n.loc, `${name} is abstract; cannot be instantiated`);
        }
        if (isTimeType(name, classes)) {   // new LocalDate(2026, 12, 29) は書けない（ADR-038）
          if (TIME[name].enum) throw err(`enum の ${name} は new で作れません（定数を使います）`, n.loc, 'enum classes may not be instantiated');
          const make = name === 'DateTimeFormatter' ? 'DateTimeFormatter.ofPattern("yyyy/MM/dd")' : name === 'Period' || name === 'Duration' ? `${name}.ofDays(3)` : `${name}.of(…)`;
          // 本物のコンストラクタは private（形が合えば private access、合わなければ引数の誤り）
          const ps = TIME[name].ctor, fits = ps && ps.length === argTypes.length && ps.every((p, i) => argTypes[i] === null || (isPrimitiveType(p) ? widens(unboxType(argTypes[i]), p) : assignable(argTypes[i], p, classes)));
          throw err(`${name} は new で作れません（${make} で作ります）`, n.loc, fits ? `${name}(${ps.join(',')}) has private access in ${name}` : `constructor ${name} in class ${name} cannot be applied to given types;`);
        }
        if (isBigType(name, classes)) {   // new BigInteger("123")・new BigInteger("ff", 16)（ADR-037）
          const ok = argTypes.length >= 1 && argTypes.length <= 2 && (argTypes[0] === null || argTypes[0] === 'String')
            && (argTypes.length === 1 || argTypes[1] === null || widens(unboxType(argTypes[1]), 'int'));
          if (!ok) {
            throw err('BigInteger を作るときに渡せるのは、数字の文字列（String）です（整数から作るときは BigInteger.valueOf(5) を使います）', n.loc,
              argTypes.length ? `no suitable constructor found for BigInteger(${argTypes.map(t => (t === 'null' ? '<null>' : t)).join(',')})` : 'no suitable constructor found for BigInteger(no arguments)');
          }
          markUnbox(n.arguments[1], argTypes[1], 'int');
          return 'BigInteger';
        }
        // new Random()・new Random(種)（ADR-022）
        if (name === 'Random' && !classes.has(name)) {
          if (!(argTypes.length === 0 || (argTypes.length === 1 && (argTypes[0] === null || widens(unboxType(argTypes[0]), 'long'))))) {
            throw err('Random を作るときに渡せるのは、種（long の整数）だけです', n.loc, `no suitable constructor found for Random(${argTypes.join(',')})`);
          }
          return 'Random';
        }
        // new AbstractMap.SimpleEntry<>(k, v)・new AbstractMap.SimpleEntry<>(entry)（SimpleImmutableEntry も。型は SimpleEntry<K,V>：Map.Entry<K,V> の下の型。ADR-039）
        if ((name === 'SimpleEntry' || name === 'SimpleImmutableEntry') && !classes.has(name)) {
          if (!n.callee.qualified && !ast.imports.some(i => /^import\s+java\.util\.(\*|AbstractMap)\s*;/.test(i.trim()))) {
            throw err('AbstractMap を使うには、ファイルの先頭に import java.util.AbstractMap; を書きます', n.loc, 'package AbstractMap does not exist');
          }
          const fromEntry = argTypes.length === 1 && (argTypes[0] === null || argTypes[0] === 'null' || ENTRY_TYPES.has(baseType(argTypes[0])));
          if (!(argTypes.length === 2 || fromEntry)) {
            throw err(`${name} を作るときに渡せるのは、キーと値 か Map.Entry です`, n.loc,
              n.genericType?.endsWith('<>') ? `cannot infer type arguments for ${name}<>` : `no suitable constructor found for ${name}(${argTypes.length ? argTypes.join(',') : 'no arguments'})`);
          }
          const diamond = !!n.genericType?.endsWith('<>');
          const explicit = typeArgs(n.genericType ?? '');
          let ta = explicit.length === 2 ? explicit : n.typeArgs?.length === 2 ? n.typeArgs : null;
          if (ta && !fromEntry) {
            argTypes.forEach((t, i) => {
              if (assignable(t, ta[i], classes, n.arguments[i])) return;
              throw err(`${name}<${ta.join(', ')}> の${i === 0 ? 'キー' : '値'}に、${t} の値は入れられません`, n.arguments[i].loc,
                diamond ? `incompatible types: cannot infer type arguments for ${name}<>` : `no suitable constructor found for ${name}(${argTypes.join(',')})`);
            });
          }
          if (!ta && diamond) {
            ta = fromEntry ? typeArgs(argTypes[0] ?? '') : argTypes.map(t => (t && t !== 'null' ? boxType(t) : 'Object'));
            if (ta.length !== 2) ta = null;
          }
          markType(n, 'entryKind', name);
          return ta ? `${name}<${ta.join(',')}>` : name;
        }
        const cls = classes.get(name);
        if (cls?.kind === 'enum') throw err(`enum の ${name} は new で作れません（定数を使います）`, n.loc, 'enum classes may not be instantiated');
        if (cls?.abstract) {
          throw err(`${cls.kind === 'interface' ? 'インターフェース' : '抽象クラス'} ${name} は new で作れません（実装したクラスを new します）`, n.loc, `${name} is abstract; cannot be instantiated`);
        }
        if (cls?.typeParams?.length) return newGeneric(n, cls, argTypes, checkFnArgs, ctx);
        if (cls) return checkNewArgs(n, cls, argTypes, checkFnArgs, ctx);
        checkFnArgs();
        return name;
      }
      case 'NewArrayExpression':
        // new T[n] は作れない（本物と同じ。型消去で、実行時には T が分からないため。ADR-015）
        if (tvars.has(baseType(n.elemType.replace(/(\[\])+$/, '')))) {
          throw err(`型パラメータ ${n.elemType.replace(/(\[\])+$/, '')} の配列は new で作れません（ArrayList<${n.elemType.replace(/(\[\])+$/, '')}> を使います）`, n.loc, 'generic array creation');
        }
        knownType(n.elemType, n.loc);
        for (const dd of n.dims) {
          const t = expr(dd, locals, ctx);
          if (t !== null && !widens(t, 'int')) throw err('配列の長さには int の値を使います', dd.loc, `incompatible types: possible lossy conversion from ${t} to int`);
        }
        if (n.init) expr(n.init, locals, ctx);
        return `${n.elemType}[]`;
      case 'ArrayExpression':
        for (const e of n.elements) {
          const t = expr(e, locals, ctx);
          if (!assignable(t, n.elemType, classes, e)) throw incompatible(t, n.elemType, e.loc);
          markUnbox(e, t, n.elemType);
        }
        return `${n.elemType}[]`;
      case 'CastExpression': {
        // (Runnable) () -> … ：キャストの型が、ラムダ式・メソッド参照を入れる先の型（JLS 15.16。ADR-031）
        if (isFn(n.argument)) {
          knownType(n.targetType, n.loc);
          checkFn(n.argument, n.targetType, locals, ctx);
          return n.targetType;
        }
        const t = expr(n.argument, locals, ctx);
        knownType(n.targetType, n.loc);
        // 型パラメータへのキャスト：実行時は消去した型で確かめる（ADR-015）
        if (tvars.has(baseType(n.targetType.replace(/(\[\])+$/, '')))) {
          markType(n, 'erasedType', substType(n.targetType, Object.fromEntries([...tvars].map(([k, b]) => [k, b ? baseType(b) : 'Object']))));
        }
        const bad = (hint = '') => err(`${t} は ${n.targetType} にキャストできません${hint}`, n.loc, `incompatible types: ${t} cannot be converted to ${n.targetType}`);
        const strNum = '（文字列と数の変換は Integer.parseInt・String.valueOf を使います）';
        if (t === null || t === 'null') { if (t === 'null' && isPrimitiveType(n.targetType)) throw err(`null は ${n.targetType} にキャストできません`, n.loc, `incompatible types: <null> cannot be converted to ${n.targetType}`); }
        else if (isPrimitiveType(n.targetType) && !isPrimitiveType(t)) {
          // 参照型 → 基本型（JLS 5.5）：ラッパー型は、取り出してから広げる向きだけ（(double) Integer は書ける、(char) Integer は書けない）。
          // Object・Number などは、その基本型のラッパー型だと確かめてから取り出す（中が Integer の Object に (double) は ClassCastException）
          const box = boxType(n.targetType);
          if (BOXES[t]) {
            if (!widens(BOXES[t], n.targetType)) throw bad();
            markUnbox(n.argument, t, n.targetType);
          } else {
            if (!assignable(box, tvars.has(t) ? tvars.get(t) ?? 'Object' : t, classes)) throw bad(strNum);
            markType(n, 'unboxCast', box);
            markUnbox(n.argument, box, n.targetType);
          }
        } else if (isPrimitiveType(t) && !isPrimitiveType(n.targetType)) {
          // 基本型 → 参照型：包んだ型が入るもの（(Integer) 5・(Object) 5・(Number) 5）だけ。(Double) 5 は書けない
          if (!assignable(boxType(t), n.targetType, classes)) throw bad(strNum);
        }
        if (t !== n.targetType && isPrimitiveType(t ?? '') && isPrimitiveType(n.targetType) && (t === 'boolean' || n.targetType === 'boolean')) throw bad();
        // SimpleEntry と SimpleImmutableEntry は別のクラス：どちらからどちらへもキャストできない（ADR-039）
        const [cf, ct] = [baseType(t ?? ''), baseType(n.targetType)];
        if (cf !== ct && Object.hasOwn(NESTED_JDK, cf) && Object.hasOwn(NESTED_JDK, ct) && !classes.has(cf) && !classes.has(ct)) throw bad();
        return n.targetType;
      }
      case 'InstanceofExpression':
        expr(n.expression, locals, ctx);
        knownType(n.targetType, n.loc);
        // o instanceof String s：s を宣言する（本物は当てはまる所だけで使える。ここでは、そのあとのブロックで使えるとゆるめに扱う）
        if (n.binding) {
          if (locals.declared(n.binding.name)) throw redeclared(n.binding.name, n.binding.loc, ctx);
          locals.vars.set(n.binding.name, n.targetType);
        }
        return 'boolean';
      case 'SwitchExpression': return switchExprType(n, locals, ctx);
      case 'LambdaExpression': case 'MethodReference': return checkFn(n, null, locals, ctx);
    }
    return null;
  }
}
