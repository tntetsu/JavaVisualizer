/**
 * gen-known-names.mjs — 本物の JDK にある名前の表（src/engine/known-names.js の PACKAGES・METHODS・FIELDS）を作り直す（ADR-034）
 *
 *   node scripts/gen-known-names.mjs            表を書き換える
 *   node scripts/gen-known-names.mjs --check    書き換えずに、今の表と同じかを確かめる（違えば終了コード 1）
 *
 * 名前は tests/tools/KnownNames.java が JDK（21。java が必要）から集める。組み込みのクラスを足したら、下の OWN に足して作り直す。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const FILE = join(ROOT, 'src/engine/known-names.js');
/** エンジンが持つクラス（公開のメソッド・フィールドの名前を表にするもの） */
const OWN = `
  java.lang.String java.lang.StringBuilder java.lang.Math java.lang.Integer java.lang.Long java.lang.Double java.lang.Character java.lang.Boolean java.lang.Short java.lang.Byte java.lang.Number java.lang.Object java.lang.System java.lang.Thread java.lang.Class java.lang.Throwable java.lang.Iterable java.lang.Comparable java.lang.Enum java.lang.Runnable java.io.PrintStream java.io.InputStream java.math.BigInteger
  java.time.LocalDate java.time.LocalTime java.time.LocalDateTime java.time.Period java.time.Duration java.time.DayOfWeek java.time.Month java.time.temporal.ChronoUnit java.time.format.DateTimeFormatter
  java.util.List java.util.ArrayList java.util.LinkedList java.util.Stack java.util.ArrayDeque java.util.PriorityQueue java.util.Queue java.util.Deque java.util.Collection java.util.Set java.util.HashSet java.util.LinkedHashSet java.util.TreeSet java.util.Map java.util.HashMap java.util.LinkedHashMap java.util.TreeMap java.util.Map$Entry java.util.Iterator java.util.Collections java.util.Arrays java.util.Objects java.util.Comparator java.util.Optional java.util.OptionalInt java.util.OptionalDouble java.util.Scanner java.util.Random
  java.util.stream.Stream java.util.stream.IntStream java.util.stream.DoubleStream java.util.stream.Collectors
  java.util.concurrent.Executors java.util.concurrent.ExecutorService java.util.concurrent.Future java.util.concurrent.CountDownLatch java.util.concurrent.TimeUnit java.util.concurrent.ConcurrentHashMap java.util.concurrent.atomic.AtomicInteger java.util.concurrent.locks.ReentrantLock java.util.concurrent.locks.Lock
  java.util.function.Function java.util.function.BiFunction java.util.function.UnaryOperator java.util.function.BinaryOperator java.util.function.Predicate java.util.function.BiPredicate java.util.function.Consumer java.util.function.BiConsumer java.util.function.Supplier java.util.function.IntBinaryOperator java.util.function.IntUnaryOperator java.util.function.IntPredicate java.util.function.IntFunction java.util.function.IntConsumer java.util.function.ToIntFunction java.util.function.ToDoubleFunction java.util.function.DoubleUnaryOperator java.util.function.DoublePredicate java.util.function.DoubleConsumer java.util.function.DoubleBinaryOperator
`.trim().split(/\s+/);

const tables = { P: {}, M: {}, F: {}, A: {} };
const out = execFileSync('java', ['-XX:-UsePerfData', join(ROOT, 'tests/tools/KnownNames.java'), ...OWN], { encoding: 'utf8', maxBuffer: 1 << 26 });
for (const l of out.split('\n')) {
  const [kind, name, list = ''] = l.split(' ');
  if (name) tables[kind][name] = list;
}
const rows = (t) => Object.entries(t).map(([k, v]) => `  ${/^\w+$/.test(k) ? k : `'${k}'`}: '${v}',`).join('\n');
const table = `/** パッケージ → 公開のクラスの名前 */
const PACKAGES = {
${rows(tables.P)}
};
/** エンジンが持つクラス → 公開のメソッドの名前（継いだものも。Object のものは Object にだけ） */
const METHODS = {
${rows(tables.M)}
};
/** エンジンが持つクラス → 公開のフィールドの名前 */
const FIELDS = {
${rows(tables.F)}
};
/** 型パラメータの数 → 総称のクラスの名前（表のパッケージの公開のクラスと Map.Entry など。x は、同じ名前で数が違うもの） */
const ARITY = {
${rows(tables.A)}
};
`;
const src = readFileSync(FILE, 'utf8');
const from = src.indexOf('/** パッケージ → '), to = src.indexOf('\nconst has = ');
if (from < 0 || to < 0) throw new Error('known-names.js の表の場所が見つからない');
const next = src.slice(0, from) + table + src.slice(to);
if (process.argv.includes('--check')) {
  console.log(next === src ? '表は本物の JDK と同じ' : '表が本物の JDK と違う（node scripts/gen-known-names.mjs で作り直す）');
  process.exit(next === src ? 0 : 1);
}
writeFileSync(FILE, next);
console.log(`書いた：クラス ${Object.values(tables.P).join(',').split(',').length}・メソッドの表 ${Object.keys(tables.M).length}`);
