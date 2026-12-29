/**
 * objects.js — クラス・インスタンス・例外（ADR-002）
 *
 * | Java | 表現 |
 * |---|---|
 * | クラス | JClass（JS のクラスのインスタンス。スナップショットでは参照を保持する） |
 * | インスタンス | { __type__: 'JObject', cls, fields: {…} }（fields はその時点の値としてスナップショットに残る） |
 * | 例外 | 例外のクラスのインスタンス（fields.message に getMessage() の値） |
 *
 * static フィールドは、グローバルのスコープに「クラス名.フィールド名」の名前で置く（ADR-002。Phase 0 の仮の置き場所）。
 */
import { JavaError, makeString, isString } from './values.js';

export class JClass {
  /**
   * @param {string} name
   * @param {JClass|null} superClass
   * @param {{ builtin?: boolean, node?: object, pkg?: string }} [opts]
   */
  constructor(name, superClass = null, { builtin = false, node = null, pkg = null } = {}) {
    this.name = name;
    this.superClass = superClass;
    this.builtin = builtin;
    this.node = node;
    this.pkg = pkg;                 // 'java.lang' など（例外の表示で使う）
    this.fields = [];               // { name, type, static, init, node }
    this.methods = new Map();       // name → Method[]
    this.ctors = [];                // Method[]
    this.initialized = false;       // static フィールドの初期化が済んだか
    this.kind = 'class';            // 'class' | 'interface' | 'enum'（ADR-008）
    this.abstract = false;          // 抽象クラス・インターフェース
    this.interfaces = [];           // JClass[]（implements・インターフェースの extends）
    this.outer = null;              // 入れ子の型なら外側の型の名前（Main.Color）
    this.local = null;              // メソッドの中のクラスなら { binary：本物の名前 Main$1Node, isStatic, from, to：名前の見える範囲 }（ADR-036）
    this.anon = null;               // 匿名クラスなら { type：new の後ろに書いた型 }。name は本物と同じ Main$1（ADR-028）
    this.constants = [];            // enum の定数（JObject。初期化のときに作る）
  }
  /** 例外のメッセージなどに使う名前（java.lang.ArithmeticException・Main.Color） */
  /** 外側の変数の写しと外側の物を持つクラスか（匿名クラスと、メソッドの中の class。ADR-028・036） */
  get inner() { return !!this.anon || (!!this.local && !this.local.isStatic); }
  get qualifiedName() { return this.anon || this.local ? this.name : this.pkg ? `${this.pkg}.${this.name}` : this.outer ? `${this.outer}.${this.name}` : this.name; }
  /** getClass().getName() と同じ名前（入れ子の型は Main$E。例外の toString()・Object.toString() が使う） */
  get binaryName() { return this.anon ? this.name : this.local ? this.local.binary : this.pkg ? `${this.pkg}.${this.name}` : this.outer ? `${this.outer.replace(/\./g, '$')}$${this.name}` : this.name; }
  toString() { return `class ${this.name}`; }
}

export const isClass = (v) => v instanceof JClass;
export const isJObject = (v) => v !== null && typeof v === 'object' && v.__type__ === 'JObject';

/** c が base（クラスかインターフェース）の下にあるか（継承と実装をたどる） */
export function isSubclassOf(c, base) {
  for (let k = c; k; k = k.superClass) {
    if (k === base) return true;
    if (k.interfaces.some(i => isSubclassOf(i, base))) return true;
  }
  return false;
}

/** c が名前 name のクラス・インターフェースの下にあるか（instanceof・キャスト・引数の型） */
export function isSubtypeName(c, name) {
  for (let k = c; k; k = k.superClass) {
    if (k.name === name) return true;
    if (k.interfaces.some(i => isSubtypeName(i, name))) return true;
  }
  return false;
}

/** クラスとその上のクラス・インターフェースを、近い順に並べる（メソッドを探す順） */
export function lookupOrder(cls) {
  const out = [];
  const seen = new Set();
  const visitIfaces = (k) => {
    for (const i of k.interfaces) {
      if (seen.has(i)) continue;
      seen.add(i);
      out.push(i);
      visitIfaces(i);
    }
  };
  for (let k = cls; k; k = k.superClass) { if (!seen.has(k)) { seen.add(k); out.push(k); } }
  for (let k = cls; k; k = k.superClass) visitIfaces(k);
  return out;
}

/** クラスの階層をたどって、インスタンスのフィールドの宣言を集める（上のクラスから順に） */
export function instanceFields(cls) {
  const chain = [];
  for (let k = cls; k; k = k.superClass) chain.unshift(k);
  return chain.flatMap(k => k.fields.filter(f => !f.static));
}

/** static フィールドの宣言を、クラスの階層をたどって探す */
export function findStaticField(cls, name) {
  // クラスの階層と、実装しているインターフェースの定数（ADR-008）
  for (const k of lookupOrder(cls)) {
    const f = k.fields.find(x => x.static && x.name === name);
    if (f) return { cls: k, field: f };
  }
  return null;
}

/** 入れ子の型の、外側の型（classes は単純な名前 → JClass。トップレベルなら null） */
export function outerClassOf(cls, classes) {
  return cls.outer ? classes.get(cls.outer.split('.').pop()) ?? null : null;
}

export function hasInstanceField(cls, name) {
  return instanceFields(cls).some(f => f.name === name);
}

/** メソッドを探す（クラスの階層をたどる）。name の候補をすべて返す（オーバーロードは呼ぶ側で選ぶ） */
export function findMethods(cls, name) {
  const out = [];
  const seen = new Set();
  // クラスの階層を先に、インターフェース（default メソッド・抽象メソッド）をあとに探す
  for (const k of lookupOrder(cls)) {
    for (const m of k.methods.get(name) ?? []) {
      const sig = m.paramTypes.join(',');
      if (seen.has(sig)) continue;   // 下のクラスのオーバーライドを優先
      seen.add(sig);
      out.push(m);
    }
  }
  return out;
}

export function makeObject(cls) {
  return { __type__: 'JObject', cls, fields: {} };
}

// ── 組み込みの例外のクラス ────────────────────────────────────────────────────

const lang = (name, sup) => new JClass(name, sup, { builtin: true, pkg: 'java.lang' });

export const ObjectClass = lang('Object', null);
const Throwable = lang('Throwable', ObjectClass);
const Exception = lang('Exception', Throwable);
const ErrorCls = lang('Error', Throwable);
const LinkageError = lang('LinkageError', ErrorCls);
const RuntimeException = lang('RuntimeException', Exception);
const IllegalArgumentException = lang('IllegalArgumentException', RuntimeException);
const IndexOutOfBoundsException = lang('IndexOutOfBoundsException', RuntimeException);

const IllegalFormatException = new JClass('IllegalFormatException', IllegalArgumentException, { builtin: true, pkg: 'java.util' });
const NoSuchElementException = new JClass('NoSuchElementException', RuntimeException, { builtin: true, pkg: 'java.util' });

/** 組み込みのインターフェース Comparable（自作のクラスが implements Comparable<T> で使う。ADR-008） */
const Comparable = new JClass('Comparable', null, { builtin: true, pkg: 'java.lang' });
Comparable.kind = 'interface';
Comparable.abstract = true;

/** 組み込みのインターフェース Comparator・Runnable（自作のクラスが implements Comparator<T> で使う。ADR-010） */
const Comparator = new JClass('Comparator', null, { builtin: true, pkg: 'java.util' });
Comparator.kind = 'interface';
Comparator.abstract = true;
const Runnable = new JClass('Runnable', null, { builtin: true, pkg: 'java.lang' });
Runnable.kind = 'interface';
Runnable.abstract = true;
/** java.lang.Thread（ADR-023）。implements Runnable。start・join などは評価器（threads.js）が受け持つ */
export const ThreadClass = new JClass('Thread', ObjectClass, { builtin: true, pkg: 'java.lang' });
ThreadClass.interfaces = [Runnable];
/** java.util.concurrent.atomic.AtomicInteger（ADR-023）。値はフィールド value に持つ（メソッドは評価器が受け持つ） */
export const AtomicIntegerClass = new JClass('AtomicInteger', ObjectClass, { builtin: true, pkg: 'java.util.concurrent.atomic' });
/** java.util.concurrent・java.util.concurrent.locks（ADR-023 段階 2）。中身は評価器（threads.js）が受け持ち、画面のための値をフィールドに持つ */
const conc = (name, pkg = 'java.util.concurrent') => new JClass(name, ObjectClass, { builtin: true, pkg });
/** Lock（ReentrantLock が実装するインターフェース。Lock lock = new ReentrantLock(); と書ける） */
export const LockIface = new JClass('Lock', null, { builtin: true, pkg: 'java.util.concurrent.locks' });
LockIface.kind = 'interface';
LockIface.abstract = true;
/** Callable<V>（submit に渡す、値を返す処理） */
export const CallableIface = new JClass('Callable', null, { builtin: true, pkg: 'java.util.concurrent' });
CallableIface.kind = 'interface';
CallableIface.abstract = true;
/**
 * 関数型インターフェースの抽象メソッドの名前（クラスで実装した値を、組み込みのメソッドから呼ぶときに使う。ADR-028）。
 * java.util.function のものは、クラス（匿名クラスも）が implements できるように、組み込みのインターフェースとしても置く
 */
export const FUNCTION_METHODS = {
  Function: 'apply', BiFunction: 'apply', UnaryOperator: 'apply', BinaryOperator: 'apply', Predicate: 'test', BiPredicate: 'test',
  Consumer: 'accept', BiConsumer: 'accept', Supplier: 'get', IntBinaryOperator: 'applyAsInt', IntUnaryOperator: 'applyAsInt',
  IntPredicate: 'test', IntFunction: 'apply', IntConsumer: 'accept', ToIntFunction: 'applyAsInt', ToDoubleFunction: 'applyAsDouble',
  DoubleUnaryOperator: 'applyAsDouble', DoublePredicate: 'test', DoubleConsumer: 'accept', DoubleBinaryOperator: 'applyAsDouble',
};
const functionIfaces = Object.keys(FUNCTION_METHODS).map(name => {
  const c = new JClass(name, null, { builtin: true, pkg: 'java.util.function' });
  c.kind = 'interface';
  c.abstract = true;
  return c;
});
const ifaceOf = (name) => functionIfaces.find(c => c.name === name);
ifaceOf('UnaryOperator').interfaces = [ifaceOf('Function')];
ifaceOf('BinaryOperator').interfaces = [ifaceOf('BiFunction')];

/** クラス cls が実装した関数型インターフェースの、抽象メソッドの名前（なければ null） */
export function functionMethodOf(cls) {
  const names = { ...FUNCTION_METHODS, Comparator: 'compare', Runnable: 'run', Callable: 'call' };
  const k = lookupOrder(cls).find(x => x.builtin && names[x.name]);
  return k ? names[k.name] : null;
}
/** Executors.newFixedThreadPool などが返すプール（本物は ThreadPoolExecutor。フィールド：poolSize・queuedTasks・completedTasks・state） */
export const ExecutorServiceClass = conc('ExecutorService');
/** submit が返す Future（本物は FutureTask。フィールド：state・result） */
export const FutureClass = conc('Future');
/** CountDownLatch（フィールド：count） */
export const CountDownLatchClass = conc('CountDownLatch');
/** ReentrantLock（フィールド：owner。持っているスレッドの名前か null） */
export const ReentrantLockClass = conc('ReentrantLock', 'java.util.concurrent.locks');
ReentrantLockClass.interfaces = [LockIface];
/** TimeUnit（enum。awaitTermination・get・await の時間の単位） */
export const TimeUnitClass = conc('TimeUnit');
TimeUnitClass.kind = 'enum';
/** TimeUnit の定数 → 1 単位のミリ秒 */
export const TIME_UNITS = { NANOSECONDS: 1e-6, MICROSECONDS: 1e-3, MILLISECONDS: 1, SECONDS: 1000, MINUTES: 60000, HOURS: 3600000, DAYS: 86400000 };
TimeUnitClass.constants = Object.keys(TIME_UNITS).map((name, ordinal) => {
  const o = makeObject(TimeUnitClass);
  Object.defineProperty(o, '__enum', { value: { name, ordinal }, enumerable: false });
  return o;
});

/** java.time の enum（曜日・月・時間の単位。メソッドは time.js。ADR-038） */
const timeEnum = (name, pkg, constants) => {
  const c = new JClass(name, ObjectClass, { builtin: true, pkg });
  c.kind = 'enum';
  c.constants = constants.split(' ').map((k, ordinal) => {
    const o = makeObject(c);
    Object.defineProperty(o, '__enum', { value: { name: k, ordinal }, enumerable: false });
    return o;
  });
  return c;
};
export const DayOfWeekClass = timeEnum('DayOfWeek', 'java.time', 'MONDAY TUESDAY WEDNESDAY THURSDAY FRIDAY SATURDAY SUNDAY');
export const MonthClass = timeEnum('Month', 'java.time', 'JANUARY FEBRUARY MARCH APRIL MAY JUNE JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER');
export const ChronoUnitClass = timeEnum('ChronoUnit', 'java.time.temporal',
  'NANOS MICROS MILLIS SECONDS MINUTES HOURS HALF_DAYS DAYS WEEKS MONTHS YEARS DECADES CENTURIES MILLENNIA ERAS FOREVER');
const DateTimeException = new JClass('DateTimeException', RuntimeException, { builtin: true, pkg: 'java.time' });

/** 組み込みのインターフェース AutoCloseable・Closeable（try (資源) で使う。ADR-020） */
const AutoCloseable = new JClass('AutoCloseable', null, { builtin: true, pkg: 'java.lang' });
AutoCloseable.kind = 'interface';
AutoCloseable.abstract = true;
const Closeable = new JClass('Closeable', null, { builtin: true, pkg: 'java.io' });
Closeable.kind = 'interface';
Closeable.abstract = true;
Closeable.interfaces = [AutoCloseable];
ExecutorServiceClass.interfaces = [AutoCloseable];   // close()（JDK 19 から。try (資源) で使える。ADR-023 段階 2）
/** 組み込みのインターフェース Iterable・Iterator（自作のクラスが implements して拡張 for で回す。ADR-021） */
const Iterable = new JClass('Iterable', null, { builtin: true, pkg: 'java.lang' });
Iterable.kind = 'interface';
Iterable.abstract = true;
const IteratorIface = new JClass('Iterator', null, { builtin: true, pkg: 'java.util' });
IteratorIface.kind = 'interface';
IteratorIface.abstract = true;

/** 組み込みのクラス（例外など）。名前 → JClass */
export const BUILTIN_CLASSES = new Map([
  ObjectClass, Throwable, Exception, ErrorCls, RuntimeException, IllegalArgumentException, IndexOutOfBoundsException,
  lang('ArithmeticException', RuntimeException),
  lang('ArrayIndexOutOfBoundsException', IndexOutOfBoundsException),
  lang('StringIndexOutOfBoundsException', IndexOutOfBoundsException),
  lang('NullPointerException', RuntimeException),
  lang('ClassCastException', RuntimeException),
  lang('NegativeArraySizeException', RuntimeException),
  lang('ArrayStoreException', RuntimeException),   // Object[] の変数が指す Integer[] に String を入れたとき（台帳 XR-069）
  lang('IllegalStateException', RuntimeException),
  lang('UnsupportedOperationException', RuntimeException),
  lang('NumberFormatException', IllegalArgumentException),
  lang('StackOverflowError', ErrorCls),
  NoSuchElementException,
  Comparable,
  Comparator,
  Runnable,
  ThreadClass,
  AtomicIntegerClass,
  LinkageError,
  lang('ExceptionInInitializerError', LinkageError),   // static の初期化の中の例外を包む（ADR-035）
  lang('NoClassDefFoundError', LinkageError),   // 初期化に失敗したクラスを、もう一度使った
  lang('IllegalThreadStateException', IllegalArgumentException),   // 2 回目の start()（ADR-023）
  lang('InterruptedException', Exception),   // Thread.sleep・join が投げうる検査例外（ADR-023。interrupt は扱わないので、実際には投げない）
  // 段階 2（ADR-023 追記）
  CallableIface, LockIface, ExecutorServiceClass, FutureClass, CountDownLatchClass, ReentrantLockClass, TimeUnitClass,
  lang('IllegalMonitorStateException', RuntimeException),   // 鍵を持たずに wait・notify・unlock
  new JClass('ExecutionException', Exception, { builtin: true, pkg: 'java.util.concurrent' }),   // Future.get：仕事の中の例外を包む
  new JClass('TimeoutException', Exception, { builtin: true, pkg: 'java.util.concurrent' }),   // Future.get(時間) の時間切れ
  new JClass('RejectedExecutionException', RuntimeException, { builtin: true, pkg: 'java.util.concurrent' }),   // shutdown の後の submit
  AutoCloseable,
  Closeable,
  // 日付と時刻（ADR-038）
  DayOfWeekClass, MonthClass, ChronoUnitClass, DateTimeException,
  new JClass('DateTimeParseException', DateTimeException, { builtin: true, pkg: 'java.time.format' }),
  new JClass('UnsupportedTemporalTypeException', DateTimeException, { builtin: true, pkg: 'java.time.temporal' }),
  Iterable,
  IteratorIface,
  ...functionIfaces,
  new JClass('IOException', Exception, { builtin: true, pkg: 'java.io' }),
  new JClass('InputMismatchException', NoSuchElementException, { builtin: true, pkg: 'java.util' }),
  new JClass('ConcurrentModificationException', RuntimeException, { builtin: true, pkg: 'java.util' }),
  new JClass('EmptyStackException', RuntimeException, { builtin: true, pkg: 'java.util' }),   // Stack の pop・peek（ADR-019）
  // printf の書式の誤り（%q・%d に文字列）。本物と同じく IllegalFormatException の下
  IllegalFormatException,
  new JClass('UnknownFormatConversionException', IllegalFormatException, { builtin: true, pkg: 'java.util' }),
  new JClass('IllegalFormatConversionException', IllegalFormatException, { builtin: true, pkg: 'java.util' }),
].map(c => [c.name, c]));

export const isThrowableClass = (c) => isSubclassOf(c, Throwable);
export const isThrowable = (v) => isJObject(v) && isThrowableClass(v.cls);

/** 例外のオブジェクトを作る（message は JS の文字列か null） */
export function makeThrowable(cls, message) {
  const o = makeObject(cls);
  o.fields.message = message === null || message === undefined ? null : makeString(message);
  return o;
}

/** 例外の getMessage() の JS の文字列（null なら null） */
export function throwableMessage(exc) {
  const m = exc.fields.message;
  return isString(m) ? m.s : null;
}

/** Java が例外の toString() で書く形（java.lang.ArithmeticException: / by zero） */
export function throwableString(exc) {
  const msg = throwableMessage(exc);
  return msg === null ? exc.cls.binaryName : `${exc.cls.binaryName}: ${msg}`;
}

/** Java の例外を JS の例外として投げるための入れ物 */
export class JThrow extends Error {
  constructor(exc, loc) {
    super(throwableString(exc));
    this.name = 'JThrow';
    this.exc = exc;
    this.loc = loc;
  }
}

/** エンジンの JavaError（ArithmeticException など）や JThrow を、Java の例外のオブジェクトにする。Java の例外でなければ null */
export function toJavaException(err) {
  if (err instanceof JThrow) return err.exc;
  if (err instanceof JavaError) {
    if (err.exc) return err.exc;
    const cls = BUILTIN_CLASSES.get(err.cls);
    if (!cls) throw new Error(`unknown exception class ${err.cls}`);
    const exc = makeThrowable(cls, err.javaMessage);
    // 同じ JavaError を 2 回変換しても、同じ例外のオブジェクトになるようにする
    Object.defineProperty(err, 'exc', { value: exc });
    return exc;
  }
  return null;
}

/** enum の定数か（ADR-008） */
export const isEnumConstant = (v) => isJObject(v) && v.__enum !== undefined;
