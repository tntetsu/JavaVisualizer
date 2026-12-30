/**
 * interpreter.js — Java の評価器（Phase 0 スパイク）
 *
 * JSInterpreter の共通コア（js-interpreter/core：Recorder・制御シグナル・Scope・クローン）を使い、
 * Java の意味論（型の変換・整数の演算・参照・クラス・例外）だけをここで実装する。
 * 実行時の値の表現は values.js・objects.js（ADR-002）、トレースに足したノード型は ADR-003。
 *
 * プログラムの実行：Program を記録し、その中で最初のクラスの static フィールドを初期化してから main を呼ぶ。
 * main はフレームとして積む（コールスタックに main が出る）。ほかのクラスの static フィールドは、
 * そのクラスを初めて使うとき（new・static メソッド・static フィールド）に初期化する（Java と同じ）。
 *
 * 評価の関数（evaluate・callMethod など）はジェネレーター関数で、子の評価を `yield` で駆動役（共通コアの drive。js-interpreter/core の trampoline.js）に渡す。
 * Java の再帰が深くなっても JS のスタックは深くならない（ADR-013、台帳 XR-018）。組み込みのメソッドから利用者のコードを
 * 呼び戻す所（toString・equals・ラムダ式など）は、駆動役を入れ子に回す（drive）。
 */
import {
  Scope, createCloner, ReturnSignal, BreakSignal, ContinueSignal,
} from 'js-interpreter/core';
import {
  JavaError, JavaCompileError, makeDouble, makeChar, makeString, makeArray, javaCloneHook,
  isInt, isLong, isDouble, isChar, isBool, isString, isArray, isCharArray, charsRange, isList, isSet, isMap, isEntry, isLambda, isNumeric, num, makeList, BOXES, baseType, boxType,
  coerce, defaultValue, isPrimitiveType, isArrayType, elemTypeOf, javaStr, typeName,
} from './values.js';
import {
  JClass, ObjectClass, BUILTIN_CLASSES, isClass, isJObject, isSubclassOf, isSubtypeName, isEnumConstant, instanceFields, findStaticField, outerClassOf, functionMethodOf,
  hasInstanceField, findMethods, makeObject, makeThrowable, isThrowable, throwableString, JThrow, toJavaException,
  ThreadClass, AtomicIntegerClass,
  ExecutorServiceClass, FutureClass, CountDownLatchClass, ReentrantLockClass, TimeUnitClass, TIME_UNITS, lookupOrder,
} from './objects.js';
import { Threads } from './threads.js';
import { TIME, isTime, timeEquals, timeHashCode, timeEnumText, callTimeMethod } from './time.js';
import { BIGINTEGER_METHODS, isBigInteger, bigHashCode, parseBigInteger, callBigIntegerMethod } from './bigint.js';
import { missingMethod, missingField, missingInherited, packageOf } from './known-names.js';
import { createBuiltins, isBuiltin, callStringMethod, createScanner, createRandom, JBuiltin } from './builtins.js';
import { substType, erasureMap, classTypeMap, showArgs, showType, superView } from './generics.js';
import {
  callListMethod, listString, createCollectionBuiltins, makeStringBuilder, isStringBuilder, callStringBuilderMethod, callWrapperMethod,
  naturalCompare,
} from './collections.js';
import {
  MAP_KINDS, SET_KINDS, constructMap, constructSet, callMapMethod, callSetMethod, callEntryMethod, createMapBuiltins,
  mapString, setString, entryString, mapHashCode, setHashCode, entryHashCode, entryEquals, simpleEntry, sourceMap, VOID,
} from './maps.js';
import { nativeLambda, createFunctionBuiltins, functionalDefault } from './lambdas.js';
import {
  isStream, isOptional, isCollector, streamOf, callStreamMethod, callOptionalMethod, createStreamBuiltins, arraysStream, optionalString,
} from './streams.js';
import { isIterator, makeIterator, callIteratorMethod } from './iterators.js';
import { QUEUE_KINDS, NON_LIST_KINDS, isQueueKind, callQueueMethod, constructQueue, queueIterator } from './queues.js';
// 駆動役と書き込みの追跡は共通コアのもの（JSInterpreter の ADR-019。台帳 XR-030。前はこのリポジトリに写しを持っていた）
import { drive, FlowRecorder, TrackedMap, noteHeapWrite } from 'js-interpreter/core';

// 呼び出しの深さの上限（main を含むフレームの数）。記録の時間が深さの 2 乗で増えるので、時間で決めた（sum(1000) が 6 秒ほど。ADR-013）。
// 本物の Java はもっと深くまで動くので、超えたときの説明は「このツールの上限」と書く（java-debugger.js）
export const MAX_CALL_DEPTH = 2000;

/** スナップショット用のクローン（配列の要素の型の印を保つ） */
export const cloneValue = createCloner(javaCloneHook);

/**
 * 記録。書き込みを数えて、書き込みのない外側のフレームは写さずに前のイベントの写しを使う（ADR-014、共通コアの TrackingRecorder）。
 * trackWrites: false は、追跡しないときと同じトレースになることを比べるテストに使う
 */
/**
 * Java の記録器（ADR-023）：スレッドを流れとして記録する（共通コアの FlowRecorder。スレッドを使わないプログラムのトレースは今までと同じ）。
 * 止まっているスレッドのフレームの変数も写す（flowStacks。★4）。データ競合の候補（race.js）は、次のイベントの races に入れる
 */
class JavaRecorder extends FlowRecorder {
  #races = null;
  noteRace(r) { (this.#races ??= []).push(Object.freeze(r)); }
  eventExtras() {
    const extras = super.eventExtras();
    if (!extras.flows) return extras;
    const races = this.#races;
    this.#races = null;
    return races ? { ...extras, races } : extras;
  }
}

export function createRecorder(maxSteps = 0, { trackWrites = true } = {}) {
  return new JavaRecorder(maxSteps, { clone: cloneValue, trackWrites, flowStacks: true });
}

/** Java のスコープ。types に宣言した変数の型、ctx（メソッドのスコープだけ）に実行中のクラスと this を持つ */
export class JScope extends Scope {
  constructor(parent = null, kind = 'block', ctx = null) {
    super(parent, kind);
    this.bindings = new TrackedMap(this);   // 書き込みを数える（共通コアの TrackedMap。ADR-014）
    this.types = new Map();
    this.ctx = ctx;
  }
}

/** switch 式の yield（値を持って switch 式を抜ける） */
class YieldSignal {
  constructor(value) { this.value = value; }
}

export const isSignal = (r) => r instanceof ReturnSignal || r instanceof BreakSignal || r instanceof ContinueSignal || r instanceof YieldSignal;

/**
 * switch（文・式）を実行する。当てはまった case から（-> の形はその case だけ）文を実行し、
 * break・yield・return などのシグナルを返す（なければ undefined）
 */
function* runSwitch(node, env, rt, d, callDepth) {
  const ev = (n, e = env) => evaluate(n, e, rt, d, callDepth);
  const v = yield ev(node.discriminant);
  const isNull = (t) => t.type === 'Literal' && t.jtype === 'null';
  const patterns = node.cases.some(c => c.tests.some(t => t.type === 'TypePattern' || isNull(t)));
  if (v === null && !node.cases.some(c => c.tests.some(isNull))) {
    // 型パターン・case null のある switch は Objects.requireNonNull と同じ（メッセージなし。ADR-020）
    if (patterns) throw npe(node.discriminant.loc);
    throw npeAt(node.discriminant.loc, 'Cannot invoke "String.hashCode()"', node.discriminant, env, rt);
  }
  // case の値は定数なので、記録せずに評価する。enum の case は定数の名前（case RED:）で比べる
  const same = (t) => {
    if (isNull(t) || v === null) return isNull(t) && v === null;
    if (isEnumConstant(v)) return t.type === 'Identifier' && t.name === v.__enum.name;
    const c = drive(_eval(t, env, rt, d, callDepth));   // case の値は定数（入れ子の駆動役で十分）
    return isString(v) ? isString(c) && c.s === v.s : isString(c) ? false : num(c) === num(v);
  };
  // 型パターン（case Integer i when i > 10）：型が合えば変数を作り、when の条件を評価する（条件の式は記録する。ADR-020）
  let senv = new JScope(env, 'block');
  let idx = -1;
  let recorded = false;   // 型パターンの case は、当てはまった所で CaseMatch を記録済み
  for (let i = 0; i < node.cases.length && idx < 0; i++) {
    for (const t of node.cases[i].tests) {
      if (t.type !== 'TypePattern') {
        if (same(t)) { idx = i; break; }
        continue;
      }
      if (v === null || !instanceOf(v, t.varType, rt)) continue;
      // 型が合った case を CaseMatch として記録し、その中でパターンの変数を作る（when の条件はそのあとに評価する）
      const penv = new JScope(env, 'block');
      const c = node.cases[i];
      rt.recorder.record({ type: 'CaseMatch', loc: c.head.loc, end: c.head.end }, penv, d, callDepth, () => {
        declare(penv, t.id.name, t.varType, v);
        return v;
      });
      if (t.guard && !(yield ev(t.guard, penv))) continue;
      senv = penv;
      idx = i;
      recorded = true;
      break;
    }
  }
  if (idx < 0) idx = node.cases.findIndex(c => c.default);
  if (idx < 0) return undefined;
  // 当てはまった case を CaseMatch として記録する（「人」のステップが止まる。ADR-003）
  const c0 = node.cases[idx];
  if (!recorded) rt.recorder.record({ type: 'CaseMatch', loc: c0.head.loc, end: c0.head.end }, senv, d, callDepth, () => v);
  const last = node.arrow ? idx + 1 : node.cases.length;
  for (let i = idx; i < last; i++) {
    for (const st of node.cases[i].consequent) {
      const r = yield ev(st, senv);
      if (isSignal(r)) return r;
    }
  }
  return undefined;
}

const compileError = (msg, loc, javac) => new JavaCompileError(msg, loc, javac);
/** 見つからないメソッド・フィールド：Java にはあって、まだ対応していないものは、そう言い切る（ADR-034） */
const noMethod = (owner, name, loc) => { const [ja, en] = missingMethod(owner, name); return compileError(ja, loc, en); };
const noField = (owner, name, loc) => { const [ja, en] = missingField(owner, name); return compileError(ja, loc, en); };
const npe = (loc, msg = null) => new JavaError('NullPointerException', msg, loc);

// ── NullPointerException の詳しいメッセージ（JEP 358。Java 21 を -g 付きでコンパイルしたときと同じ文面。ADR-006） ──

/**
 * null だった式の書き方（"n.next"・"Main.head"・"nodes[i]"・the return value of "Node.getNext()"）。書けなければ null
 * @returns {{ text: string, quoted: boolean }|null}
 */
function describeNull(node, env, rt) {
  switch (node.type) {
    case 'Identifier': {
      const name = node.name;
      const s = localScope(name, env);
      if (s) return { text: s.captured?.has(name) ? `this.val$${name}` : name, quoted: true };   // 匿名クラスがとらえた変数は、本物ではフィールド val$x
      const ctx = ctxOf(env);
      const f = fieldInScope(ctx, name, rt);
      if (!f) return null;
      return { text: f.isStatic ? `${f.cls.name}.${name}` : `${outerPath(ctx.thisObj, f.obj)}.${name}`, quoted: true };
    }
    case 'Literal': return { text: node.raw, quoted: true };
    case 'Super': return { text: 'this', quoted: true };
    case 'ThisExpression': {
      const ctx = ctxOf(env);
      return { text: node.qualifier ? outerPath(ctx.thisObj, enclosing(ctx, rt).find(at => at.cls.name === node.qualifier)?.obj) : 'this', quoted: true };
    }
    case 'MemberExpression': {
      if (node.computed) {
        const a = describeNull(node.object, env, rt), i = describeNull(node.property, env, rt);
        return a?.quoted && i?.quoted ? { text: `${a.text}[${i.text}]`, quoted: true } : null;
      }
      if (node.object.type === 'Identifier' && (rt.classes.has(node.object.name)) && !localScope(node.object.name, env)) {
        return { text: `${node.object.name}.${node.property.name}`, quoted: true };
      }
      const o = describeNull(node.object, env, rt);
      return o?.quoted ? { text: `${o.text}.${node.property.name}`, quoted: true } : null;
    }
    case 'CallExpression': {
      const sig = methodDescriptor(node, rt);
      return sig ? { text: `the return value of "${sig}"`, quoted: false } : null;
    }
  }
  return null;
}

/** String のメソッドの引数の型（NullPointerException のメッセージの "String.length()" の形） */
function stringMethodParams(name, argNodes) {
  const n = argNodes.length;
  const charArg = argNodes[0]?.type === 'Literal' && argNodes[0].jtype === 'char';
  switch (name) {
    case 'charAt': case 'repeat': return 'int';
    case 'substring': return n === 2 ? 'int, int' : 'int';
    case 'indexOf': case 'lastIndexOf': return [charArg ? 'int' : 'String', ...(n > 1 ? ['int'] : [])].join(', ');
    case 'equals': return 'Object';
    case 'contains': return 'CharSequence';
    case 'replace': return charArg ? 'char, char' : 'CharSequence, CharSequence';
    case 'split': return n === 2 ? 'String, int' : 'String';
    case 'formatted': return 'Object[]';
    case 'compareTo': case 'equalsIgnoreCase': case 'startsWith': case 'endsWith': case 'concat': return 'String';
  }
  return '';
}

/** java.util のコレクションのメソッドの引数の型（型引数を消した形。"java.util.Map.get(Object)"） */
const JDK_PARAMS = {
  Map: { get: 'Object', getOrDefault: 'Object, Object', remove: 'Object', put: 'Object, Object', putIfAbsent: 'Object, Object', replace: 'Object, Object' },
  List: { get: 'int', remove: 'int', set: 'int, Object' },
  Entry: { setValue: 'Object' },
};
const JDK_FAMILY = { HashMap: 'Map', TreeMap: 'Map', LinkedHashMap: 'Map', ConcurrentHashMap: 'Map', Map: 'Map', ArrayList: 'List', List: 'List', Entry: 'Entry', SimpleEntry: 'Entry', SimpleImmutableEntry: 'Entry' };

/** 呼び出しの式のメソッドの書き方（"Node.move(int, String)"）。静的な検査が付けた型の印から作る */
function methodDescriptor(node, rt) {
  const recv = node.recvType;
  if (!recv) return null;
  const name = node.callee.type === 'Identifier' ? node.callee.name : node.callee.property.name;
  const fam = JDK_FAMILY[baseType(recv)];
  if (fam) {
    const cls = baseType(recv) === 'Entry' ? 'Map$Entry' : JDK_FAMILY[baseType(recv)] === 'Entry' ? `AbstractMap$${baseType(recv)}` : baseType(recv);
    return `java.util.${cls}.${name}(${JDK_PARAMS[fam][name] ?? ''})`;
  }
  // クラスの名前は本物の名前（Main$Box）、引数の型は型パラメータを消した型（T → Object）
  const cls = rt.classes.get(baseType(recv));
  // 書き換えていない Object のメソッドは、本物でも Object のメソッドとして呼ぶ（"Object.toString()"）
  if (name === 'getClass' || (cls && /^(toString|hashCode|equals)$/.test(name) && !findMethods(cls, name).length)) return `Object.${name}(${name === 'equals' ? 'Object' : ''})`;
  const m = cls && findMethods(cls, name).find(x => x.paramTypes.join(',') === node.signature);
  const params = node.libParams ? node.libParams.map(t => jvmTypeName(t, rt)).join(', ') : m ? (m.erasedParamTypes ?? m.paramTypes).map(t => jvmTypeName(t, rt)).join(', ')
    : recv === 'String' ? stringMethodParams(name, node.arguments) : /^(equals|compareTo)$/.test(name) ? 'Object' : '';
  return `${jvmTypeName(recv, rt)}.${name}(${params})`;
}
/** java.time のメソッドの引数の型（known-names.js の表にないもの） */
const TIME_PARAMS = { ChronoLocalDate: 'java.time.chrono.ChronoLocalDate', ChronoLocalDateTime: 'java.time.chrono.ChronoLocalDateTime' };
/** 例外の説明に出る型の名前（型引数はなし。String・Object だけはパッケージを付けない） */
function jvmTypeName(t, rt) {
  const [, base, dims] = /^([^<[]*)(?:<.*>)?((?:\[\])*)$/.exec(t) ?? [null, t, ''];
  const cls = rt.classes.get(base);
  // 本物は java.lang.Object・java.lang.String で始まる名前から java.lang. を取って書く（StringBuilder も）
  const full = cls ? cls.binaryName : TIME_PARAMS[base] ?? (packageOf(base) ? `${packageOf(base)}.${base}` : base);
  return `${full.replace(/^java\.lang\.(?=Object|String)/, '')}${dims}`;
}

/** 「何をしようとしたか」（英語の action）の日本語 */
function actionJa(action) {
  let m;
  if ((m = action.match(/^Cannot read field "(\w+)"$/))) return `フィールド ${m[1]} を読めません`;
  if ((m = action.match(/^Cannot assign field "(\w+)"$/))) return `フィールド ${m[1]} に値を入れられません`;
  if ((m = action.match(/^Cannot invoke "java\.lang\.\w+\.(\w+)Value\(\)"$/))) return `${m[1]} の値を取り出せません`;
  if ((m = action.match(/^Cannot invoke "(?:[\w.$]+\.)?(\w+)\(.*\)"$/))) return `メソッド ${m[1]}() を呼べません`;
  if (/^Cannot load from/.test(action)) return '配列の要素を読めません';
  if (/^Cannot store to/.test(action)) return '配列の要素に値を入れられません';
  if (action === 'Cannot read the array length') return '配列の長さ（length）を読めません';
  if (action === 'Cannot throw exception') return '例外として投げられません';
  return null;
}

/**
 * NullPointerException を作る。action は「何をしようとしたか」、nullNode は null だった式。
 * 日本語の表示のための説明（「n.next」が null … なので、フィールド value を読めません）を hint に持たせる
 */
function npeAt(loc, action, nullNode, env, rt) {
  const d = nullNode ? describeNull(nullNode, env, rt) : null;
  const e = npe(loc, d ? `${action} because ${d.quoted ? `"${d.text}"` : d.text} is null` : action);
  const what = d ? (d.quoted ? `「${d.text}」` : `メソッド ${d.text.replace(/^the return value of "(.*)"$/, '$1')} の戻り値`) : null;
  const ja = actionJa(action);
  if (what && ja) e.hint = `${what}が null（何も指していない）なので、${ja}`;
  return e;
}

/** 配列の種類（"int array"・"object array"） */
const arrayKind = (arrType) => {
  const e = arrType && arrType.endsWith('[]') ? arrType.slice(0, -2) : null;
  return e && isPrimitiveType(e) ? `${e} array` : 'object array';
};

// ── 実行の準備 ────────────────────────────────────────────────────────────────

/**
 * extends・implements に書いた、このツールが継げない Java のクラス・インターフェース（class L<T> extends LinkedList<T>・implements LongSupplier）。
 * Java にある名前なら「まだ対応していません」、なければ書き間違い（ADR-034。台帳 XR-085）
 */
function missingSuper(kind, t, loc, imports) {
  const base = baseType(t), pkg = packageOf(base, imports);
  // Map.Entry を実装する・AbstractMap.SimpleEntry を継ぐ（ADR-039）
  if (base === 'Entry' || base === 'SimpleEntry' || base === 'SimpleImmutableEntry') {
    return compileError(`${base === 'Entry' ? 'Map.Entry を実装する（implements）' : `AbstractMap.${base} を継ぐ（extends）`}書き方は、このツールはまだ対応していません`, loc,
      `${base === 'Entry' ? 'implementing java.util.Map.Entry' : `extending java.util.AbstractMap.${base}`} is not supported yet`);
  }
  if (pkg) {
    return compileError(`${base}（${pkg}.${base}）を${kind === 'class' ? '継ぐ（extends）' : '実装する・継ぐ（implements・extends）'}書き方は、このツールはまだ対応していません`, loc,
      `${kind === 'class' ? 'extending' : 'implementing'} ${pkg}.${base} is not supported yet`);
  }
  return compileError(`${kind === 'class' ? 'クラス' : 'インターフェース'} ${kind === 'class' ? t : base} が見つかりません`, loc, 'cannot find symbol');
}

/** AST のクラス宣言から JClass を作る */
export function buildClasses(ast) {
  const classes = new Map();
  for (const decl of ast.body) {
    const name = decl.id.name;
    if (classes.has(name)) throw compileError(`クラス ${name} が 2 回宣言されています`, decl.loc, `duplicate class: ${name}`);
    const cls = new JClass(name, null, { node: decl });
    cls.kind = decl.kind ?? 'class';
    cls.typeParams = decl.typeParams ?? [];   // 総称クラスの型パラメータ（ADR-015）
    cls.abstract = !!decl.abstract;
    cls.outer = decl.outer ?? null;
    if (decl.anonymous) cls.anon = { type: decl.anonymous };   // 匿名クラス（ADR-028）。上のクラスかインターフェースかは、下で決める
    cls.local = decl.local ?? null;   // メソッドの中のクラス（ADR-036）
    cls.record = decl.record ?? null;   // record の成分 [{ name, type }]（ADR-020）
    classes.set(name, cls);
  }
  for (const cls of classes.values()) {
    const decl = cls.node;
    if (cls.anon) {
      // new の後ろの型が、インターフェースなら implements、クラスなら extends。見つからない型は、静的な検査が誤りにする
      const t = baseType(cls.anon.type), sup = classes.get(t) ?? BUILTIN_CLASSES.get(t);
      if (sup?.kind === 'interface') decl.interfaces = [cls.anon.type];
      else if (sup) decl.superClass = { type: 'Identifier', name: cls.anon.type, loc: decl.id.loc, end: decl.id.end };
    }
    if (decl.superClass) {
      const sup = classes.get(baseType(decl.superClass.name)) ?? BUILTIN_CLASSES.get(baseType(decl.superClass.name));
      if (!sup) throw missingSuper('class', decl.superClass.name, decl.superClass.loc, ast.imports);
      cls.superClass = sup;
    } else cls.superClass = cls.kind === 'interface' ? null : ObjectClass;
    // implements・インターフェースの extends（Comparable は組み込みのインターフェース。ADR-008）
    cls.interfaces = (decl.interfaces ?? []).map(t => {
      const i = classes.get(baseType(t)) ?? BUILTIN_CLASSES.get(baseType(t));
      if (!i) throw missingSuper('interface', t, decl.loc, ast.imports);
      return i;
    });
    // enum の定数は、その enum の型の static final フィールド（初期化は ensureInit が定数を作って行う）
    (decl.constants ?? []).forEach((c, ordinal) => {
      cls.fields.push({ name: c.name, type: cls.name, static: true, final: true, init: null, enumConstant: { ...c, ordinal } });
    });
    for (const m of decl.body.body) {
      if (m.type === 'FieldDeclaration') {
        for (const d of m.declarations) {
          cls.fields.push({ name: d.id.name, type: d.varType, static: m.static, final: m.final, init: d.init, node: m, decl: d });
        }
      } else if (m.type === 'MethodDefinition') {
        const method = {
          name: m.kind === 'constructor' ? cls.name : m.key.name,
          kind: m.kind, cls, static: m.static,
          params: m.value.params.map(p => p.name),
          paramTypes: m.value.params.map(p => p.varType),
          varargs: !!m.value.params.at(-1)?.varargs,   // 最後の引数が T...（ADR-020）
          returnType: m.returnType,
          throws: m.throws ?? [],
          abstract: !!m.abstract,
          body: m.value.body, node: m,
          typeParams: m.typeParams ?? [],   // 総称メソッドの型パラメータ（ADR-015）
        };
        // 実行時にメソッドを選ぶときの引数の型は、型パラメータを消去した型（T → Object、T extends Comparable<T> → Comparable）
        const tps = [...(decl.scopeTypeParams ?? []), ...(m.static ? [] : cls.typeParams), ...method.typeParams];   // 匿名クラスは、囲むクラス・メソッドの T も使う（ADR-028）
        if (tps.length) method.erasedParamTypes = method.paramTypes.map(t => substType(t, erasureMap(tps)));
        if (m.value.body) Object.defineProperty(m.value.body, 'methodBody', { value: true, enumerable: false });
        if (m.kind === 'constructor') cls.ctors.push(method);
        else {
          if (!cls.methods.has(method.name)) cls.methods.set(method.name, []);
          cls.methods.get(method.name).push(method);
        }
      }
    }
  }
  // record の成分の読み出しのメソッド（書いていなければ足す。本体は return this.x;。ADR-020）
  for (const cls of classes.values()) {
    for (const c of cls.record ?? []) {
      if ((cls.methods.get(c.name) ?? []).some(m => !m.static && m.paramTypes.length === 0)) continue;
      const comp = cls.node.body.body.find(f => f.type === 'FieldDeclaration' && f.recordComponent && f.declarations[0].id.name === c.name);
      // 本体の位置は見出しの成分（record P(int x) の int x）。本物のデバッガーも、読み出しのメソッドに入ると見出しの行に止まる
      const { loc, end } = comp.declarations[0];
      const body = { type: 'BlockStatement', loc, end: null, body: [{ type: 'ReturnStatement', loc, end: null,
        argument: { type: 'MemberExpression', loc, end, computed: false, object: { type: 'ThisExpression', loc, end }, property: { type: 'Identifier', name: c.name, loc, end } } }] };
      Object.defineProperty(body, 'methodBody', { value: true, enumerable: false });
      const method = { name: c.name, kind: 'method', cls, static: false, params: [], paramTypes: [], varargs: false, returnType: c.type,
        throws: [], abstract: false, body, node: { loc, value: { params: [] } }, typeParams: [], accessor: true };
      if (!cls.methods.has(c.name)) cls.methods.set(c.name, []);
      cls.methods.get(c.name).push(method);
    }
  }
  // 継承の循環
  for (const cls of classes.values()) {
    const seen = new Set();
    for (let k = cls; k; k = k.superClass) {
      if (seen.has(k)) throw compileError(`クラス ${cls.name} の継承が循環しています`, cls.node.loc, `cyclic inheritance involving ${cls.name}`);
      seen.add(k);
    }
  }
  return classes;
}

/**
 * 実行時の状態を作る。
 * @param {Recorder} recorder
 * @param {Map<string, JClass>} classes
 */
export function createRuntime(recorder, classes, { stdin = '' } = {}) {
  const rt = {
    input: { text: stdin.replace(/\r\n?/g, '\n'), pos: 0 },   // Scanner が読む入力欄の内容（ADR-005）
    recorder, classes,
    builtins: createBuiltins(),
    global: new JScope(null, 'global'),
    globalTypes: {},   // static フィールド（Main.count）の型。フレームから参照する（画面の型の表示。ADR-002 追記）
    interned: new Map(),
    callCount: 0,
    methodValues: new Map(),   // メソッドの組 → 呼び出し先の値（methodValue）
    nativeValues: new Map(),   // 組み込みのメソッドの名前 → 呼び出し先の値（nativeValue）
    hashes: new WeakMap(),
    nextHash: 0x1b6d3586,
  };
  // スレッド（ADR-023 段階 1）。スレッドの中で捕まえられなかった例外は、本物と同じく標準エラーに 1 行を書き、そのスレッドだけを終える
  rt.threads = new Threads(rt, {
    uncaught: (th, e) => {
      if (e instanceof JavaCompileError) return false;
      const exc = toJavaException(e);
      if (!exc) return false;
      rt.recorder.write(`Exception in thread "${th.name}" ${throwableString(exc)}\n`, 'error');
      return true;
    },
    // 段階 2：仕事（submit）の中の例外は Future が受け取る（Java の例外だけ。まだ対応していない形などはそのまま投げる）
    catchable: (e) => !(e instanceof JavaCompileError) && !!toJavaException(e),
    // Future が決まった・プールが変わった：画面のためのフィールドを書き直す
    settled: (f) => syncFuture(f.obj, rt),
    poolChanged: (pool) => syncPool(pool.obj),
  });
  rt.intern = (s) => {
    if (!rt.interned.has(s)) rt.interned.set(s, makeString(s));
    return rt.interned.get(s);
  };
  // 組み込みのメソッドに渡す道具（String.valueOf・出力）
  rt.bctx = {
    str: (v) => stringOf(v, rt),
    write: (text) => rt.recorder.write(text),   // rt.recorder を見る（ライブラリの repr が使い捨ての記録器に差し替える。ADR-017 決定 5）
    intern: rt.intern,
    clock: () => rt.threads?.now ?? 0,   // Thread.sleep で進めた仮の時計（LocalTime.now()。ADR-038）
    unsupported: (ja, en) => { throw compileError(`${ja}はまだ対応していません`, rt.callSite?.loc, `${en} is not supported yet`); },
    equals: (a, b) => javaEquals(a, b, rt),
    compareTo: (a, b) => javaCompareTo(a, b, rt),
    natural: (a, b) => naturalCompare(a, b, rt.bctx),   // 自然な順（Arrays.sort。ADR-036）
    hashCode: (v) => javaHashCode(v, rt),
    // ラムダ式・関数型インターフェースの値を呼ぶ（forEach・sort などの組み込みのメソッドから。ADR-010）
    makeArray: (t, xs) => makeArray(t, xs),
    reverseOrder: (c) => (c === null ? functionalDefault(null, 'reverseOrder', [], rt.bctx) : functionalDefault(c, 'reversed', [], rt.bctx)),
    call: (f, args, name) => {
      // 組み込みのメソッド（forEach・sort など）がラムダ式を呼ぶ：呼んだ所（rt.callSite）に「ラムダ式の呼び出し」の
      // イベント（LambdaCall）を記録し、その中で本体を実行する。「人」のステップが、各回で本体に入る・戻る所に止まる
      // 組み込みのメソッド（replaceAll など）は、ラムダ式を呼ぶ合間にも中身を書き換えるので、呼ぶ前に知らせる（ADR-014）
      noteHeapWrite();
      const site = rt.callSite;
      if (site && isLambda(f) && f.__fn.node) {
        const fn = f.__fn;
        if (!fn.callNode) fn.callNode = { type: 'LambdaCall', loc: fn.node.loc, end: fn.node.end, range: fn.node.range };
        return rt.recorder.record(fn.callNode, site.env, site.depth, site.callDepth,
          () => drive(callFunctional(f, args, rt, site.depth + 1, site.callDepth, fn.node.loc, name)));
      }
      const { depth, callDepth, loc } = site ?? currentDepths(rt);
      return drive(callFunctional(f, args, rt, depth, callDepth, loc ?? site?.loc, name));
    },
  };
  for (const [k, v] of createCollectionBuiltins()) rt.builtins.set(k, v);
  for (const [k, v] of createMapBuiltins()) rt.builtins.set(k, v);
  for (const [k, v] of createFunctionBuiltins()) rt.builtins.set(k, v);
  for (const [k, v] of createStreamBuiltins()) rt.builtins.set(k, v);
  rt.builtins.get('Arrays').members.stream = arraysStream;   // Arrays.stream(配列)（ADR-011）
  // Executors・TimeUnit（ADR-023 段階 2）
  rt.builtins.set('Executors', new JBuiltin('Executors', {
    newFixedThreadPool: ([n]) => newPoolObject(n, rt, false),
    newSingleThreadExecutor: () => newPoolObject(1, rt, true),
  }, 'java.util.concurrent'));
  rt.builtins.set('TimeUnit', new JBuiltin('TimeUnit', Object.fromEntries(TimeUnitClass.constants.map(c => [c.__enum.name, c])), 'java.util.concurrent'));
  return rt;
}

/** 深さを、直前に記録したイベントから求める（組み込みのメソッドからユーザーの toString を呼ぶとき） */
function currentDepths(rt) {
  const last = rt.recorder.trace[rt.recorder.trace.length - 1];
  return { depth: last ? last.depth + 1 : 0, callDepth: rt.recorder.callStack.length, loc: last?.loc };
}

/** String.valueOf(v)：オブジェクトはユーザーの toString() があれば呼ぶ */
export function stringOf(v, rt, inherited = false) {
  return javaStr(v, (o) => {
    if (isList(o)) return listString(o, rt.bctx);
    if (isMap(o)) return mapString(o, rt.bctx);
    if (isSet(o)) return setString(o, rt.bctx);
    if (isEntry(o)) return entryString(o, rt.bctx);
    if (isOptional(o)) return optionalString(o, rt.bctx);
    // ストリーム（本物は java.util.stream.ReferencePipeline$Head@…）
    if (isStream(o)) return `java.util.stream.${o.kind === 'Stream' ? 'ReferencePipeline' : o.kind.replace('Stream', 'Pipeline')}$Head@${identityHash(o, rt).toString(16)}`;
    // イテレーター（本物は java.util.ArrayList$Itr@… など。名前はクラスごとに違うので、インターフェースの名前で書く）
    if (isIterator(o)) return `java.util.Iterator@${identityHash(o, rt).toString(16)}`;
    // ラムダ式の値（本物は Main$$Lambda/0x…@1b6d3586。数は本物と違う。ADR-010）
    if (isLambda(o)) return `${o.__fn.ctx?.cls?.name ?? 'java.util.Comparator'}$$Lambda@${identityHash(o, rt).toString(16)}`;
    if (isStringBuilder(o)) return o.fields.value.s;
    if (isJObject(o)) {
      // inherited：Object から継いだ toString() そのもの（super.toString()。書き換えたものは呼ばない）
      const m = !(inherited && o === v) && findMethods(o.cls, 'toString').find(x => x.paramTypes.length === 0 && !x.static);
      if (m) {
        const { depth, callDepth, loc } = currentDepths(rt);
        noteHeapWrite();   // 組み込みのメソッドの途中からの呼び戻し（ADR-014。bctx.call と同じ）
        const r = drive(callMethod(m, o, [], rt, depth, callDepth, loc));
        return r === null ? 'null' : r.s;
      }
      if (isThrowable(o)) {
        // 上書きした getMessage() があれば、toString() はそれを使う（本物の Throwable.toString と同じ）
        const gm = findMethods(o.cls, 'getMessage').find(x => x.paramTypes.length === 0 && !x.static && x.body);
        if (!gm) return throwableString(o);
        const { depth, callDepth, loc } = currentDepths(rt);
        noteHeapWrite();
        const msg = drive(callMethod(gm, o, [], rt, depth, callDepth, loc));
        return msg === null ? o.cls.binaryName : `${o.cls.binaryName}: ${msg.s}`;
      }
      if (isEnumConstant(o)) return timeEnumText(o);
      if (o.cls === AtomicIntegerClass) return String(o.fields.value);   // ADR-023
      // Thread の toString（本物は Thread[#番号,名前,優先度,グループ]。番号は本物では JVM の中のスレッドの数で変わるので、ここでは作った順。
      // 終わったスレッドはグループが null なので空（本物と同じ）。ADR-023）
      if (o.__thread) return `Thread[#${o.__thread.id || '?'},${o.__thread.name},5,${o.__thread.state === 'done' ? '' : 'main'}]`;
      // 段階 2：本物の toString と同じ形（プール・Future・CountDownLatch・ReentrantLock。ADR-023 追記）
      const conc = concurrentString(o, rt);
      if (conc !== null) return conc;
      // record の toString（Point[x=1, y=2]。ADR-020）
      if (o.cls.record) return `${o.cls.name}[${o.cls.record.map(c => `${c.name}=${stringOf(o.fields[c.name], rt)}`).join(', ')}]`;
      // 本物は 名前@hashCode() の 16 進。hashCode() を書き換えていれば、その値
      const own = rt.recorder && findMethods(o.cls, 'hashCode').some(x => x.paramTypes.length === 0 && !x.static && x.body);
      return `${o.cls.binaryName}@${own ? (javaHashCode(o, rt) >>> 0).toString(16) : identityHash(o, rt).toString(16)}`;
    }
    if (isArray(o)) return `${arrayDescriptor(o.__jelem)}@${identityHash(o, rt).toString(16)}`;
    if (isClass(o)) return `class ${o.name}`;
    return String(o);
  });
}

/** Java の equals（ユーザーの equals(Object) があれば呼ぶ。ArrayList の contains・indexOf・remove などで使う） */
export function javaEquals(a, b, rt) {
  if (a === null || b === null) return a === b;
  if (isString(a)) return isString(b) && a.s === b.s;
  if (isBigInteger(a)) return isBigInteger(b) && a.v === b.v;   // ADR-037
  if (isTime(a)) return timeEquals(a, b);   // ADR-038
  if (isList(a) && NON_LIST_KINDS.has(a.__jlist)) return a === b;   // ArrayDeque・PriorityQueue は Object の equals（ADR-019）
  if (isList(a)) return callListMethod(a, 'equals', [b], rt.bctx) === true;
  if (isMap(a)) return callMapMethod(a, 'equals', [b], rt.bctx) === true;
  if (isSet(a)) return callSetMethod(a, 'equals', [b], rt.bctx) === true;
  if (isEntry(a)) return entryEquals(a, b, rt.bctx);
  if (isArray(a) || isLambda(a) || isBuiltin(a)) return a === b;   // getClass() の値・Random などは Object の equals
  if (isJObject(a)) {
    const m = findMethods(a.cls, 'equals').find(x => !x.static && x.paramTypes.length === 1 && x.paramTypes[0] === 'Object');
    if (m) {
      const { depth, callDepth, loc } = currentDepths(rt);
      noteHeapWrite();
      return drive(callMethod(m, a, [b], rt, depth, callDepth, loc)) === true;
    }
    // record の equals：同じクラスで、成分がどれも等しい（数は値で、double は Double.compare で、物は equals で。ADR-020）
    if (a.cls.record) return a === b || (isJObject(b) && b.cls === a.cls && a.cls.record.every(c => recordSame(a.fields[c.name], b.fields[c.name], c.type, rt)));
    return a === b;
  }
  if (isStringBuilder(a)) return a === b;
  return callWrapperMethod(a, 'equals', [b], rt.bctx);
}

/** record の成分どうしが等しいか（プリミティブの成分は ==、double は Double.compare、ほかは Objects.equals） */
function recordSame(x, y, type, rt) {
  if (type === 'double' || type === 'float') return Object.is(num(x), num(y)) || (Number.isNaN(num(x)) && Number.isNaN(num(y)));
  if (isPrimitiveType(type)) return isLong(x) || isLong(y) ? BigInt(x) === BigInt(y) : num(x) === num(y);
  return x === null ? y === null : javaEquals(x, y, rt);
}

/** 自作のクラス（Comparable）・enum の compareTo（Collections.sort などの自然な順序。ADR-008） */
export function javaCompareTo(a, b, rt) {
  const m = findMethods(a.cls, 'compareTo').find(x => !x.static && x.paramTypes.length === 1 && x.body);
  if (m) {
    const { depth, callDepth, loc } = currentDepths(rt);
    noteHeapWrite();
    return drive(callMethod(m, a, [b], rt, depth, callDepth, loc));
  }
  if (isEnumConstant(a) && isEnumConstant(b)) return a.__enum.ordinal - b.__enum.ordinal;
  throw new JavaError('ClassCastException', `class ${a.cls.name} cannot be cast to class java.lang.Comparable`);
}

/** Java の hashCode（String・ラッパー型は本物と同じ値。オブジェクトはユーザーの hashCode() があれば呼ぶ） */
export function javaHashCode(v, rt) {
  if (v === null) return 0;
  if (isString(v)) return callStringMethod(v, 'hashCode', [], rt.bctx);
  if (isInt(v)) return v;
  if (isLong(v)) return Number(BigInt.asIntN(32, v ^ (BigInt.asUintN(64, v) >> 32n)));
  if (isChar(v)) return v.code;
  if (isBigInteger(v)) return bigHashCode(v);
  if (isTime(v) && v.kind !== 'DateTimeFormatter') return timeHashCode(v);
  if (isBool(v)) return v ? 1231 : 1237;
  if (isDouble(v)) {
    const buf = new DataView(new ArrayBuffer(8));
    buf.setFloat64(0, Number.isNaN(v.v) ? NaN : v.v);
    return (buf.getInt32(0) ^ buf.getInt32(4)) | 0;
  }
  if (isList(v) && NON_LIST_KINDS.has(v.__jlist)) return identityHash(v, rt);
  if (isList(v)) return callListMethod(v, 'hashCode', [], rt.bctx);
  if (isMap(v)) return mapHashCode(v, rt.bctx);
  if (isSet(v)) return setHashCode(v, rt.bctx);
  if (isEntry(v)) return entryHashCode(v, rt.bctx);
  if (isJObject(v)) {
    const m = findMethods(v.cls, 'hashCode').find(x => !x.static && x.paramTypes.length === 0);
    if (m) {
      const { depth, callDepth, loc } = currentDepths(rt);
      noteHeapWrite();
      return drive(callMethod(m, v, [], rt, depth, callDepth, loc));
    }
    // record の hashCode：成分ごとに 31 * h + 成分のハッシュ（本物の ObjectMethods と同じ。ADR-020）
    if (v.cls.record) return v.cls.record.reduce((h, c) => (Math.imul(31, h) + javaHashCode(v.fields[c.name], rt)) | 0, 0);
  }
  return identityHash(v, rt);
}

function identityHash(o, rt) {
  if (!rt.hashes.has(o)) { rt.hashes.set(o, rt.nextHash); rt.nextHash = (rt.nextHash * 1103515245 + 12345) & 0x7fffffff; }
  return rt.hashes.get(o);
}

const DESCRIPTORS = { int: 'I', long: 'J', double: 'D', float: 'F', char: 'C', boolean: 'Z', short: 'S', byte: 'B' };
function arrayDescriptor(elem) {
  if (isArrayType(elem)) return `[${arrayDescriptor(elemTypeOf(elem))}`;
  if (DESCRIPTORS[elem]) return `[${DESCRIPTORS[elem]}`;
  return `[L${elem === 'String' || elem === 'Object' || BOXES[elem] ? `java.lang.${elem}` : Object.hasOwn(TIME, elem) || elem === 'BigInteger' ? `${packageOf(elem)}.${elem}` : elem};`;
}

// ── 名前の解決 ────────────────────────────────────────────────────────────────

/** 実行中のメソッドの情報（クラス・this）。メソッドの外（static フィールドの初期化）は scope の ctx */
function ctxOf(env) {
  for (let e = env; e; e = e.parent) if (e.ctx) return e.ctx;
  return { cls: null, thisObj: null, method: null };
}

/**
 * 名前だけで書いたフィールド・メソッドを探すクラスの列（内側から順）：自分のクラスと this、囲むクラスとそのインスタンス。
 * 囲むクラスのインスタンスがあるのは匿名クラスだけ（作ったときの this。static の入れ子のクラスには null。ADR-028）
 */
function enclosing(ctx, rt) {
  const chain = [];
  let { cls, thisObj: obj } = ctx;
  while (cls) {
    chain.push({ cls, obj });
    obj = cls.inner ? innerOf(obj, cls)?.outerThis ?? null : null;
    cls = outerClassOf(cls, rt.classes);
  }
  return chain;
}
/** 名前だけで書いたフィールドを持つ、いちばん内側のクラス（{ cls, obj, field, isStatic }）。なければ null */
function fieldInScope(ctx, name, rt) {
  for (const { cls, obj } of enclosing(ctx, rt)) {
    if (hasInstanceField(cls, name)) return { cls, obj, isStatic: false };
    const sf = findStaticField(cls, name);
    if (sf) return { ...sf, obj: null, isStatic: true };
  }
  return null;
}
/** 物 obj が、クラス cls（か、その下のクラス）の物として持つ、外側の物と変数の写し（ADR-028・036）。なければ null */
const innerOf = (obj, cls) => obj?.__inner?.get(cls) ?? null;
/** this から、囲むクラスのインスタンス target への道（NullPointerException の文面。本物の合成のフィールド this$0 をたどる形） */
function outerPath(obj, target) {
  const up = (o) => innerOf(o, o?.cls)?.outerThis ?? null;
  let text = 'this';
  for (let o = obj; o && o !== target; o = up(o)) {
    let n = 0;
    for (let k = up(up(o)); k; k = up(k)) n++;
    text += `.this$${n}`;
  }
  return text;
}
const noInstance = (name, loc) => compileError(`static メソッドの中では、インスタンスのフィールド ${name} は使えません`, loc, `non-static variable ${name} cannot be referenced from a static context`);

/** ローカル変数を宣言したスコープ（メソッドの外へは探さない） */
function localScope(name, env) {
  for (let e = env; e && e.kind !== 'global'; e = e.parent) {
    if (e.types.has(name) && !e.hidden?.has(name)) return e;
    if (e.kind === 'function') break;
  }
  return null;
}

const staticKey = (cls, name) => `${cls.name}.${name}`;

/**
 * 変数を宣言する（型を記録し、値があれば入れる）。型はメソッドのフレームの varTypes にも書く（画面の型の表示）
 * @param {any} [value] 省略すると、値を入れない（int y; の形）
 */
function declare(env, name, type, ...value) {
  env.types.set(name, type);
  const ctx = ctxOf(env);
  // 総称メソッド・総称クラスの中では、型パラメータを実際の型で見せる（T a → Integer a。ADR-015）
  if (ctx.frame) ctx.frame.varTypes[name] = ctx.tmap ? substType(type, ctx.tmap) : type;
  if (value.length) env.bindings.set(name, value[0]);
}

/** 変数・フィールド・クラスの名前を参照する */
function lookupName(name, env, rt, loc) {
  const s = localScope(name, env);
  if (s) {
    if (!s.bindings.has(name)) throw compileError(`変数 ${name} に値を入れる前に使っています`, loc, `variable ${name} might not have been initialized`);
    return s.bindings.get(name);
  }
  const ctx = ctxOf(env);
  const f = fieldInScope(ctx, name, rt);
  if (f && !f.isStatic) {
    if (!f.obj) throw noInstance(name, loc);
    rt.threads.access(f.obj, name, false, loc, `${f.obj.cls.name}.${name}`);
    return f.obj.fields[name];
  }
  if (f) {
    ensureInit(f.cls, rt);
    const key = staticKey(f.cls, name);
    rt.threads.access(rt.global, key, false, loc, key);
    return rt.global.bindings.get(key);
  }
  if (rt.classes.has(name)) return rt.classes.get(name);
  if (rt.builtins.has(name)) return rt.builtins.get(name);
  if (BUILTIN_CLASSES.has(name)) return BUILTIN_CLASSES.get(name);
  throw compileError(`「${name}」という変数は宣言されていません`, loc, 'cannot find symbol');
}

/**
 * 代入の対象。{ get, set, type } を返す。添字・オブジェクトの式は、ここで評価する（右辺より先。Java の評価の順序）
 */
function* lvalue(node, env, rt, d, callDepth) {
  const ev = (n) => evaluate(n, env, rt, d, callDepth);
  if (node.type === 'Identifier') {
    const name = node.name;
    const s = localScope(name, env);
    if (s) {
      return {
        type: s.types.get(name),
        get: () => {
          if (!s.bindings.has(name)) throw compileError(`変数 ${name} に値を入れる前に使っています`, node.loc, `variable ${name} might not have been initialized`);
          return s.bindings.get(name);
        },
        set: (v) => s.bindings.set(name, v),
      };
    }
    const ctx = ctxOf(env);
    const f = fieldInScope(ctx, name, rt);
    if (f && !f.isStatic) {
      if (!f.obj) throw noInstance(name, node.loc);
      return fieldLvalue(f.obj, name, node.loc, rt);
    }
    if (f) return staticLvalue(f, rt, node.loc);
    throw compileError(`「${name}」という変数は宣言されていません`, node.loc, 'cannot find symbol');
  }
  if (node.type === 'MemberExpression' && node.computed) {
    const arr = yield ev(node.object);
    const idx = coerce(yield ev(node.property), 'int');
    const check = (store) => {
      if (arr === null) throw npeAt(node.loc, `Cannot ${store ? 'store to' : 'load from'} ${arrayKind(node.objType)}`, node.object, env, rt);
      if (idx < 0 || idx >= arr.length) throw new JavaError('ArrayIndexOutOfBoundsException', `Index ${idx} out of bounds for length ${arr.length}`, node.loc);
    };
    return { type: arr?.__jelem, get: () => { check(false); return arr[idx]; }, set: (v) => { check(true); checkArrayStore(arr, v, node.loc, rt); noteHeapWrite(); arr[idx] = v; } };
  }
  if (node.type === 'MemberExpression') {
    const name = node.property.name;
    if (node.object.type === 'Super' || (node.object.type === 'ThisExpression' && !node.object.qualifier)) {
      const ctx = ctxOf(env);
      if (!ctx.thisObj) throw compileError('static メソッドの中では this は使えません', node.loc, 'non-static variable this cannot be referenced from a static context');
      if (node.object.type === 'ThisExpression') yield ev(node.object);
      return fieldLvalue(ctx.thisObj, name, node.loc, rt);
    }
    const obj = yield ev(node.object);
    if (isClass(obj)) {
      const sf = findStaticField(obj, name);
      if (!sf) throw compileError(`クラス ${obj.name} に static フィールド ${name} はありません`, node.loc, 'cannot find symbol');
      return staticLvalue(sf, rt, node.loc);
    }
    if (obj === null) {
      // 代入（=）なら「代入」、複合代入・++ なら先に読むので「読む」の NullPointerException
      return {
        type: undefined,
        get: () => { throw npeAt(node.loc, `Cannot read field "${name}"`, node.object, env, rt); },
        set: () => { throw npeAt(node.loc, `Cannot assign field "${name}"`, node.object, env, rt); },
      };
    }
    if (isArray(obj) && name === 'length') throw compileError('配列の length には代入できません', node.loc, 'cannot assign a value to final variable length');
    if (!isJObject(obj)) throw compileError(`${typeName(obj)} にフィールド ${name} はありません`, node.loc, 'cannot find symbol');
    return fieldLvalue(obj, name, node.loc, rt);
  }
  throw compileError('ここには代入できません', node.loc, 'unexpected type');
}

/** 実行時のクラスの名前（getClass().getName() と同じ形。java.lang.Integer・Main$Point・[I） */
function runtimeClassName(v) {
  if (isArray(v)) return arrayDescriptor(v.__jelem);
  if (isBigInteger(v)) return 'java.math.BigInteger';
  if (isTime(v)) return `${TIME[v.kind].pkg}.${v.kind}`;
  if (isJObject(v)) return v.cls.binaryName;
  const n = typeName(v);
  return isString(v) ? 'java.lang.String' : isPrimitiveType(n) ? `java.lang.${boxType(n)}` : n;
}

/** 配列（要素の型は作ったときのもの）に参照型の値を入れられるか。Object[] の変数から Integer[] に String を入れると ArrayStoreException（JLS 10.5） */
function checkArrayStore(arr, v, loc, rt) {
  const e = arr.__jelem;
  if (v === null || e === undefined || isPrimitiveType(e) || arrayElemFits(v, e, rt)) return;
  throw new JavaError('ArrayStoreException', runtimeClassName(v), loc);
}
/** 値 v が要素の型 e の配列に入るか。型パラメータなど、実行時に決まらない型の配列は確かめない */
function arrayElemFits(v, e, rt) {
  const known = isArrayType(e) || BOXES[e] || e === 'String' || e === 'Number' || rt.classes.has(baseType(e));
  return !known || instanceOf(v, e, rt);
}

// 読み書きは、データ競合の候補を探すためにスケジューラーに知らせる（ADR-023。スレッドが 1 つのうちは何もしない）
function fieldLvalue(obj, name, loc, rt) {
  const f = instanceFields(obj.cls).find(x => x.name === name);
  if (!f) throw compileError(`クラス ${obj.cls.name} にフィールド ${name} はありません`, loc, 'cannot find symbol');
  const label = `${obj.cls.name}.${name}`;
  return {
    type: f.type,
    get: () => { rt.threads.access(obj, name, false, loc, label); return obj.fields[name]; },
    set: (v) => { rt.threads.access(obj, name, true, loc, label); noteHeapWrite(); obj.fields[name] = v; },
  };
}

function staticLvalue({ cls, field }, rt, loc) {
  ensureInit(cls, rt);
  const key = staticKey(cls, field.name);
  return {
    type: field.type,
    get: () => { rt.threads.access(rt.global, key, false, loc, key); return rt.global.bindings.get(key); },
    set: (v) => { rt.threads.access(rt.global, key, true, loc, key); rt.global.bindings.set(key, v); },
  };
}

// ── クラスの初期化・オブジェクトの生成 ──────────────────────────────────────

/** static フィールドを初期化する（クラスを初めて使うとき。上のクラスから） */
export function ensureInit(cls, rt) {
  if (cls?.initFailed) throw new JavaError('NoClassDefFoundError', `Could not initialize class ${cls.binaryName}`);
  if (!cls || cls.builtin || cls.initialized) return;
  cls.initialized = true;
  try {
    ensureInit(cls.superClass, rt);
    initStatics(cls, rt);
  } catch (e) {
    // static の初期化の中の例外は、ExceptionInInitializerError で包む（Error の下のものは、そのまま。JLS 12.4.2。ADR-035）
    const exc = toJavaException(e);
    if (exc) cls.initFailed = true;
    if (!exc || isSubtypeName(exc.cls, 'Error')) throw e;
    const wrapped = new JavaError('ExceptionInInitializerError', null, e.loc);
    Object.defineProperty(toJavaException(wrapped), '__cause', { value: exc, enumerable: false });
    throw wrapped;
  }
}
function initStatics(cls, rt) {
  const statics = cls.fields.filter(f => f.static);
  for (const f of statics) {
    rt.global.bindings.set(staticKey(cls, f.name), defaultValue(f.type));
    rt.global.types.set(staticKey(cls, f.name), f.type);
    rt.globalTypes[staticKey(cls, f.name)] = f.type;
  }
  const env = new JScope(rt.global, 'block', { cls, thisObj: null, method: null });
  const { depth, callDepth } = currentDepths(rt);
  // enum の定数を、書いた順に作る（コンストラクタの引数があれば呼ぶ）。定数ごとにフィールドの初期化として記録する（ADR-008）
  for (const f of statics.filter(x => x.enumConstant)) {
    const c = f.enumConstant;
    rt.recorder.record({ type: 'FieldDeclaration', loc: c.loc, end: null }, env, depth, callDepth, () => {
      const obj = makeObject(cls);
      Object.defineProperty(obj, '__enum', { value: { name: c.name, ordinal: c.ordinal }, enumerable: false });
      for (const fi of instanceFields(cls)) obj.fields[fi.name] = defaultValue(fi.type);
      const args = c.arguments.map(a => drive(evaluate(a, env, rt, depth + 1, callDepth)));
      drive(construct(cls, obj, args, rt, depth + 1, callDepth, c.loc));
      cls.constants.push(obj);
      rt.global.bindings.set(staticKey(cls, f.name), obj);
      return obj;
    });
  }
  // static の初期化はクラスごとに 1 回だけなので、入れ子の駆動役で回す（名前の参照など、同期の所から呼ばれる）
  drive(runFieldInits(cls, true, null, env, rt, depth, callDepth));
}

/**
 * コンストラクタの中で、フィールドの初期化子と初期化ブロックを実行する。そこからは、コンストラクタの引数は見えない
 * （int y = x + 1; の x は、引数の x でなくフィールドの x。ADR-035）
 */
function* runInstanceInits(ctx, env, rt, depth, callDepth) {
  let fenv = env;
  while (fenv.kind !== 'function') fenv = fenv.parent;
  fenv.hidden = new Set(ctx.method.params);
  try {
    yield runFieldInits(ctx.cls, false, ctx.thisObj, env, rt, depth, callDepth);
  } finally { fenv.hidden = null; }
}

/** フィールドの初期化子（FieldDeclaration ごとに記録する）と初期化ブロック（ADR-035）を、書いた順に実行する（static か、インスタンスか） */
function* runFieldInits(cls, isStatic, obj, env, rt, depth, callDepth) {
  const nodes = cls.node.body.body.filter(m => m.static === isStatic
    && (m.type === 'InitializerBlock' || (m.type === 'FieldDeclaration' && m.declarations.some(d => d.init))));
  for (const node of nodes) {
    if (node.type === 'InitializerBlock') {
      if (isStatic) yield runStaticBlock(cls, node, env, rt, depth, callDepth);
      else yield evaluate(node.body, env, rt, depth, callDepth);
      continue;
    }
    const tok = rt.recorder.enter(node, env, depth, callDepth);
    for (const f of cls.fields.filter(x => x.node === node && x.init)) {
      const v = assignConvert(yield evalInit(f.init, env, rt, depth + 1, callDepth), f.type);
      if (isStatic) rt.global.bindings.set(staticKey(cls, f.name), v);
      else { noteHeapWrite(); obj.fields[f.name] = v; }
    }
    rt.recorder.exit(tok, undefined);
  }
}

/** static { … } を、名前が「static { }」のフレームの中で実行する（本物の <clinit>。ブロックの変数を見せるため。ADR-035） */
function* runStaticBlock(cls, node, env, rt, depth, callDepth) {
  rt.callCount += 1;
  const frame = { name: 'static { }', loc: node.loc, args: [], callId: rt.callCount, varTypes: {}, globalTypes: rt.globalTypes };
  const fenv = new JScope(rt.global, 'function', { cls, thisObj: null, method: null, frame });
  // フレームの外に記録を 1 つ置く（FieldDeclaration と同じ）。ないと、呼び出し木が、続けて始まる main をこのフレームの続きと見る
  const tok = rt.recorder.enter(node, env, depth, callDepth);
  rt.recorder.pushFrame(frame, fenv);
  try {
    yield evaluate(node.body, fenv, rt, depth + 1, callDepth + 1);
  } finally { rt.recorder.popFrame(); }
  rt.recorder.exit(tok, undefined);
}

/** new クラス名(引数) */
function* instantiate(cls, args, rt, depth, callDepth, loc, signature, jtype, closures = null) {
  if (cls.builtin) {
    if (cls === ThreadClass || cls === AtomicIntegerClass || cls === CountDownLatchClass || cls === ReentrantLockClass) {
      const obj = makeObject(cls);
      yield construct(cls, obj, args, rt, depth, callDepth, loc);
      return obj;
    }
    if (isSubclassOf(cls, ObjectClass) && cls !== ObjectClass) return makeThrowable(cls, isString(args[0]) ? args[0].s : null);
    return makeObject(cls);
  }
  ensureInit(cls, rt);
  const obj = makeObject(cls);
  attachInner(obj, cls, closures);
  // 総称クラスのインスタンスは、作ったときの型（Box<String>）を見出しのために持つ（実行の意味には使わない。ADR-015）
  if (jtype) obj.jtype = jtype;
  for (const f of instanceFields(cls)) obj.fields[f.name] = defaultValue(f.type);
  yield construct(cls, obj, args, rt, depth, callDepth, loc, signature);
  return obj;
}

/**
 * 匿名クラスのインスタンスを作る（ADR-028）。本物は、外側のインスタンス（this$0）と、使っている外側の変数の写し（val$x）を
 * 合成のフィールドに持つ。ここでは列挙されない __inner に持ち、画面には出さない。上のクラスのコンストラクタより先に入れる
 * （コンストラクタが呼ぶ、上書きしたメソッドからも見える）
 */
function* instantiateAnonymous(node, args, env, rt, depth, callDepth) {
  const cls = rt.classes.get(node.anonymous);
  ensureInit(cls, rt);
  const rec = closureOf(cls, env), { tmap } = rec;
  const obj = makeObject(cls);
  attachInner(obj, cls, new Map([...rec.closures ?? [], [cls, rec]]));
  obj.jtype = `${cls.name} (${tmap ? substType(node.objType, tmap) : node.objType})`;   // 見出し：Main$1 (Comparator<String>)
  for (const f of instanceFields(cls)) obj.fields[f.name] = defaultValue(f.type);
  yield construct(cls, obj, args, rt, depth, callDepth, node.loc, node.signature);
  return obj;
}
/**
 * new ArrayList<>() {{ add(1); }} のブロックを、作った物を this にして実行する（ADR-036）。本物の匿名クラスのコンストラクタと同じく、
 * クラスの名前（Main$1）のフレームで動かす
 */
function* runInitBlocks(node, obj, env, rt, depth, callDepth) {
  const cls = rt.classes.get(node.initBlocks);
  const rec = closureOf(cls, env);
  Object.defineProperty(obj, '__anonName', { value: cls.name, enumerable: false });
  attachInner(obj, cls, new Map([...rec.closures ?? [], [cls, rec]]));
  rt.callCount += 1;
  const frame = { name: cls.name, loc: node.loc, args: [], callId: rt.callCount, varTypes: {}, globalTypes: rt.globalTypes };
  const fenv = new JScope(rt.global, 'function', { cls, thisObj: obj, method: null, frame, tmap: rec.tmap, closures: rec.closures });
  declare(fenv, 'this', rec.tmap ? substType(cls.anon.type, rec.tmap) : cls.anon.type, obj);
  const names = declareCaptured(fenv, rec, cls.ownCaptures);
  if (names.length) frame.captured = names;
  rt.recorder.pushFrame(frame, fenv);
  try {
    yield runFieldInits(cls, false, obj, fenv, rt, depth + 1, callDepth + 1);
  } finally { rt.recorder.popFrame(); }
  return obj;
}
/** クラス cls が、いまの場所 env から写して持つもの：外側の物・使う外側の変数・型引数・ここから見えるメソッドの中のクラスの写し */
function closureOf(cls, env) {
  const { thisObj, tmap = null, closures = null } = ctxOf(env);
  const captured = new Map();
  for (const name of cls.captures?.keys() ?? []) {
    const s = localScope(name, env);
    if (s?.bindings.has(name)) captured.set(name, { type: tmap ? substType(s.types.get(name), tmap) : s.types.get(name), value: s.bindings.get(name) });
  }
  return { outerThis: thisObj ?? null, captured, tmap, closures };
}
/** 物 obj に、クラス cls とその上のクラスの写しを持たせる（列挙されない __inner。クラス → 写し） */
function attachInner(obj, cls, closures) {
  const own = new Map();
  for (let k = cls; k; k = k.superClass) if (k.inner && closures?.has(k)) own.set(k, closures.get(k));
  if (own.size) Object.defineProperty(obj, '__inner', { value: own, enumerable: false });
}
/**
 * メソッドの中のクラスの宣言を通ったとき：外側の変数をこの時点の値で写しておく（変わらない変数だけなので、new のときに写すのと同じ。ADR-036）。
 * 表は作り直す（前の回に作ったラムダ式・物は、前の回の写しを見続ける）
 */
function declareLocalClass(cls, env) {
  if (!cls.inner) return;
  const rec = closureOf(cls, env), ctx = ctxOf(env);
  rec.closures = ctx.closures = new Map([...ctx.closures ?? [], [cls, rec]]);
}
/** とらえた外側の変数のうち names を、スコープ env のローカル変数として置く（ラムダ式と同じ見せ方）。置いた名前を返す */
function declareCaptured(env, inner, names) {
  env.captured = new Set();
  for (const name of names ?? []) {
    const c = inner.captured.get(name);
    if (!c) continue;
    declare(env, name, c.type, c.value);
    env.captured.add(name);
  }
  return [...env.captured];
}

/** コンストラクタを実行する（なければ既定のコンストラクタ：上のクラスの引数なしのコンストラクタとフィールドの初期化） */
function* construct(cls, obj, args, rt, depth, callDepth, loc, signature) {
  if (cls === ThreadClass) return initThread(obj, args, rt);
  if (cls === AtomicIntegerClass) {
    obj.fields.value = args.length ? args[0] : 0;
    return;
  }
  // new CountDownLatch(数)・new ReentrantLock([公平か])（ADR-023 段階 2）
  if (cls === CountDownLatchClass) {
    if (args[0] < 0) throw new JavaError('IllegalArgumentException', 'count < 0', loc);
    Object.defineProperty(obj, '__latch', { value: rt.threads.newLatch(args[0]), enumerable: false });
    obj.fields.count = args[0];
    return;
  }
  if (cls === ReentrantLockClass) {
    obj.fields.owner = null;
    return;
  }
  if (cls.builtin) {
    if (cls !== ObjectClass && isString(args[0])) { noteHeapWrite(); obj.fields.message = args[0]; }   // 2 段に継いだ例外では、外側のコンストラクタの this も変わる
    return;
  }
  if (cls.ctors.length === 0) {
    if (args.length && !cls.anon) throw compileError(`クラス ${cls.name} のコンストラクタは引数を受け取りません`, loc, `constructor ${cls.name} in class ${cls.name} cannot be applied to given types;`);
    // 匿名クラスの引数は、上のクラスのコンストラクタに渡す（ADR-028）
    yield construct(cls.superClass, obj, cls.anon ? args : [], rt, depth, callDepth, loc, cls.anon ? signature : undefined);
    const env = new JScope(rt.global, 'block', { cls, thisObj: obj, method: null, tmap: innerOf(obj, cls)?.tmap ?? null, closures: innerOf(obj, cls)?.closures ?? null });
    if (cls.inner) declareCaptured(env, innerOf(obj, cls), cls.ownCaptures);
    yield runFieldInits(cls, false, obj, env, rt, depth, callDepth);
    return;
  }
  const c = chooseMethod(cls.ctors, args, loc, cls.name, signature);
  yield callMethod(c, obj, args, rt, depth, callDepth, loc);
}

// ── メソッドの呼び出し ────────────────────────────────────────────────────────

/** 実行時の値が型 t の引数として渡せるか。渡せるなら「遠さ」（0 = そのまま）、渡せないなら -1 */
function argDistance(v, t) {
  switch (t) {
    case 'int': return isInt(v) ? 0 : isChar(v) ? 1 : -1;
    case 'long': return isLong(v) ? 0 : isInt(v) || isChar(v) ? 1 : -1;
    case 'double': case 'float': return isDouble(v) ? 0 : isNumeric(v) ? 2 : -1;
    case 'char': return isChar(v) ? 0 : -1;
    case 'short': case 'byte': return -1;
    case 'boolean': return isBool(v) ? 0 : -1;
    case 'String': return v === null || isString(v) ? 0 : -1;
    case 'Class': return v === null || v?.javaClass ? 0 : -1;
    case 'Object': return v === null ? 1 : isJObject(v) || Array.isArray(v) || isString(v) ? 1 : 5;   // プリミティブは包んで渡す
    // T extends Comparable<T> を消去した型（ADR-015）：文字列・数・文字・真偽値の箱と、Comparable を実装したクラス
    case 'Comparable': return v === null || isString(v) || isNumeric(v) || isBool(v) || (isJObject(v) && isSubtypeName(v.cls, 'Comparable')) ? 1 : -1;
  }
  if (v === null) return isPrimitiveType(t) ? -1 : 0;
  if (isArrayType(t)) return isArray(v) ? 0 : -1;
  // ラッパー型（Integer は int の値を包む）・リスト
  if (BOXES[t]) { const d = argDistance(v, BOXES[t]); return d === 0 ? 1 : -1; }
  if (/^(ArrayList|List|LinkedList|Stack|ArrayDeque|PriorityQueue|Queue|Deque)$/.test(baseType(t))) return instanceOf(v, t) ? 0 : -1;
  if (/^(Map|HashMap|TreeMap|LinkedHashMap|ConcurrentHashMap)$/.test(baseType(t))) return isMap(v) ? 0 : -1;
  if (/^(Set|HashSet|TreeSet|LinkedHashSet)$/.test(baseType(t))) return isSet(v) ? 0 : -1;
  if (baseType(t) === 'Collection') return isList(v) || isSet(v) ? 1 : -1;   // ArrayDeque・PriorityQueue も（印は __jlist。ADR-019）
  if (baseType(t) === 'Entry') return isEntry(v) ? 0 : -1;
  if (/^Simple(Immutable)?Entry$/.test(baseType(t)) && !isJObject(v)) return isEntry(v) && v.__jentryKind === baseType(t) ? 0 : -1;   // ADR-039
  if (isJObject(v)) {
    let dist = 0;
    for (let k = v.cls; k; k = k.superClass, dist++) if (k.name === baseType(t)) return dist;
    if (isSubtypeName(v.cls, baseType(t))) return 3;   // インターフェース
  }
  return -1;
}

/** オーバーロードの中から、実行時の引数の型でいちばん近いものを選ぶ（ADR-002 の簡略版） */
function chooseMethod(cands, args, loc, name, signature) {
  // 静的な検査が、引数の宣言の型で選んだメソッド（JLS 15.12.2）。オーバーライドは呼ぶ側が実行時のクラスで選ぶ
  if (signature !== undefined) {
    const m = cands.find(x => x.paramTypes.join(',') === signature);
    if (m) return m;
  }
  let best = null, bestScore = Infinity;
  for (const m of cands) {
    if (m.paramTypes.length !== args.length) continue;
    let score = 0;
    const pts = m.erasedParamTypes ?? m.paramTypes;
    for (let i = 0; i < args.length && score >= 0; i++) {
      const dd = argDistance(args[i], pts[i]);
      score = dd < 0 ? -1 : score + dd;
    }
    if (score >= 0 && score < bestScore) { best = m; bestScore = score; }
  }
  if (!best) {
    const types = args.map(typeName).join(',');
    throw compileError(`${name}(${types}) に当てはまるメソッド（引数の数と型）がありません`, loc, `method ${name} cannot be applied to given types;`);
  }
  return best;
}

/** インスタンスのメソッドを、オブジェクトの実際のクラスから探し直す（オーバーライド） */
function dispatch(obj, m) {
  for (let k = obj.cls; k && k !== m.cls; k = k.superClass) {
    const o = (k.methods.get(m.name) ?? []).find(x => !x.static && x.body && x.paramTypes.join(',') === m.paramTypes.join(','));
    if (o) return o;
  }
  return m;
}

/** 値を型 t の変数に入れるための変換（代入の変換。プリミティブの拡大・定数の縮小） */
function assignConvert(v, t) {
  if (t === 'var' || t === undefined) return v;
  if (isPrimitiveType(t)) {
    // null の Integer などを int に入れる（取り出す）と NullPointerException（ADR-007）
    if (v === null) throw new JavaError('NullPointerException', `Cannot unbox null value to ${t}`);
    return coerce(v, t);
  }
  return v;
}

// ── ラムダ式・メソッド参照（ADR-010） ─────────────────────────────────────────

/** ラムダ式の画面の表示（ƒ x -> x * 2。長いものは切り詰める） */
const lambdaName = (text) => (text.length > 32 ? `${text.slice(0, 31)}…` : text);

/**
 * ラムダ式の値を作る。本物の Java と同じく、本体が使う外側の変数（静的な検査が captures に集めた名前）の値を、
 * 作ったときに写しておく（実質的に final なので、写しても同じ値）
 */
function makeLambda(node, env, rt) {
  const captured = [];
  for (const name of node.captures ?? []) {
    const s = localScope(name, env);
    if (s && s.bindings.has(name)) captured.push([name, s.types.get(name), s.bindings.get(name)]);
  }
  const { cls, thisObj, method, closures } = ctxOf(env);
  const f = { __type__: 'JLambda', name: lambdaName(node.text) };
  Object.defineProperty(f, '__fn', { value: { node, captured, ctx: { cls, thisObj, method, ...(closures ? { closures } : {}) }, arity: node.params.length }, enumerable: false });
  return f;
}

/**
 * メソッド参照の値を作る。Integer::sum・Main::isEven（static）、String::length（1 つ目の引数のメソッド）、
 * System.out::println・obj::m（作ったときの値のメソッド）、Point::new（コンストラクタ）
 */
function* makeMethodRef(node, env, rt, d, callDepth) {
  const o = node.object;
  // ArrayList::new・HashMap::new・StringBuilder::new（組み込みのクラスのコンストラクタ）
  const lib = o.type === 'Identifier' && node.name === 'new' && !localScope(o.name, env) && !rt.classes.has(o.name) ? o.name : null;
  if (lib && (lib === 'ArrayList' || lib === 'StringBuilder' || lib === 'BigInteger' || MAP_KINDS.has(lib) || SET_KINDS.has(lib) || QUEUE_KINDS.has(lib))) {
    const f = { __type__: 'JLambda', name: node.text };
    const make = (args) => (lib === 'ArrayList' ? makeList(Array.isArray(args[0]) ? args[0] : [])
      : lib === 'StringBuilder' ? makeStringBuilder(args, rt.bctx)
        : lib === 'BigInteger' ? parseBigInteger(args[0])
        : QUEUE_KINDS.has(lib) ? constructQueue(lib, args, null, rt.bctx)
        : MAP_KINDS.has(lib) ? constructMap(lib, args, {}, rt.bctx) : constructSet(lib, args, null, rt.bctx));
    Object.defineProperty(f, '__fn', { value: { native: make, iface: node.fnType }, enumerable: false });
    return f;
  }
  const typeName = o.type === 'Identifier' && isTypeName(o, env, rt);
  const target = typeName ? lookupName(o.name, env, rt, o.loc) : yield evaluate(o, env, rt, d + 1, callDepth);
  if (!typeName && target === null) throw npe(node.loc);
  const site = { loc: node.loc, end: node.end, callee: { loc: node.loc, object: null }, arguments: [] };
  const name = node.name;
  let arity;
  let call;   // 呼ぶ（ジェネレーターを返す）
  if (typeName && name === 'new') {
    call = function* (args, depth, cd, loc) { return yield instantiate(target, args, rt, depth, cd, loc, undefined, undefined, ctxOf(env).closures); };
  } else if (typeName && isClass(target)) {
    const statics = findMethods(target, name).filter(m => m.static);
    arity = statics[0]?.paramTypes.length ?? ((findMethods(target, name)[0]?.paramTypes.length ?? 0) + 1);
    call = function* (args, depth, cd, loc) {
      const st = statics.filter(m => m.paramTypes.length === args.length);
      if (st.length) { ensureInit(target, rt); return yield callMethod(chooseMethod(st, args, loc, name), null, args, rt, depth, cd, loc); }
      return yield invokeOn(args[0], name, args.slice(1), { ...site, loc }, env, rt, depth, cd);
    };
  } else if (typeName && isBuiltin(target)) {
    // Integer::sum・Math::max・String::valueOf は static、String::length・String::compareTo は 1 つ目の引数のメソッド
    const isStatic = typeof target.members[name] === 'function';
    arity = isStatic ? undefined : target.name === 'BigInteger' ? 1 + BIGINTEGER_METHODS[name].params[0].length : TIME[target.name] && !rt.classes.has(target.name) ? 1 + TIME[target.name].methods[name].params[0].length : name === 'compareTo' || name === 'equals' || name === 'compareToIgnoreCase' ? 2 : 1;
    call = function* (args, depth, cd, loc) {
      return yield (isStatic ? invokeOn(target, name, args, { ...site, loc }, env, rt, depth, cd)
        : invokeOn(args[0], name, args.slice(1), { ...site, loc }, env, rt, depth, cd));
    };
  } else {
    call = function* (args, depth, cd, loc) { return yield invokeOn(target, name, args, { ...site, loc }, env, rt, depth, cd); };
  }
  const f = { __type__: 'JLambda', name: node.text };
  Object.defineProperty(f, '__fn', { value: { ref: call, arity, node }, enumerable: false });
  return f;
}

/**
 * ラムダ式・メソッド参照・関数型インターフェースを実装した自作のオブジェクトを呼ぶ。
 * name は抽象メソッドの名前（自作のオブジェクトのとき、どのメソッドを呼ぶか）
 */
function* callFunctional(f, args, rt, depth, callDepth, loc, name) {
  if (f === null || f === undefined) throw npe(loc);
  if (isJObject(f)) {
    // 自作のクラスで実装した Supplier など：組み込みのメソッドが名前を決めずに呼ぶときは、インターフェースの抽象メソッド（ADR-028）
    const own = (nm) => findMethods(f.cls, nm).filter(m => !m.static && m.body && m.paramTypes.length === args.length);
    let cands = own(name);
    const fm = cands.length ? null : functionMethodOf(f.cls);
    if (fm) { name = fm; cands = own(fm); }
    if (!cands.length) throw compileError(`クラス ${f.cls.name} にメソッド ${name} はありません`, loc, 'cannot find symbol');
    return yield callMethod(dispatch(f, chooseMethod(cands, args, loc, name)), f, args, rt, depth, callDepth, loc);
  }
  const fn = f.__fn;
  if (fn.native) {
    try { return fn.native(args, rt.bctx); } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = loc; throw e; }
  }
  if (fn.ref) return yield fn.ref(args, depth, callDepth, loc);
  return yield callLambda(fn, args, rt, depth, callDepth, loc);
}

// ── スレッド（ADR-023 段階 1。スケジューラーは threads.js） ─────────────────────

/** new Thread(…)・extends Thread のオブジェクトに、スケジューラーのスレッドの情報を付ける。引数は ()・(Runnable)・(Runnable, String)・(String) */
function initThread(obj, args, rt) {
  let target = null, name = null;
  for (const a of args) {
    if (isString(a)) name = a.s;
    else if (a !== null) target = a;
  }
  const th = rt.threads.create(obj, { target, name, body: (t) => threadBody(obj, t, rt) });
  Object.defineProperty(obj, '__thread', { value: th, enumerable: false });
}

/** スレッドの本体：自分の run()（extends Thread）か、渡された Runnable の run()。フレームの呼んだ所は start() の位置 */
function* threadBody(obj, th, rt) {
  return yield runOfThread(obj, th, rt, 0, 0, th.createdAt);
}

/** Thread の run()（start() の本体と、t.run() と直接呼んだとき） */
function* runOfThread(obj, th, rt, depth, callDepth, loc) {
  const own = findMethods(obj.cls, 'run').filter(m => !m.static && m.body && m.params.length === 0);
  if (own.length) return yield callMethod(dispatch(obj, own[0]), obj, [], rt, depth, callDepth, loc);
  if (th.target === null) return undefined;
  return yield callFunctional(th.target, [], rt, depth, callDepth, loc, 'run');
}

/** 鍵の名前（待ちの説明に出す）：オブジェクトは Counter@1b6d3586、static synchronized はクラス（Counter.class） */
function lockName(key, rt) {
  if (isClass(key)) return `${key.name}.class`;
  return `${typeName(key)}@${identityHash(key, rt).toString(16)}`;
}

/** 今のスレッドのオブジェクト（Thread.currentThread()）。main は初めて聞かれたときに作る */
function currentThreadObject(rt) {
  const th = rt.threads.cur;
  if (!th.obj) {
    th.obj = makeObject(ThreadClass);
    Object.defineProperty(th.obj, '__thread', { value: th, enumerable: false });
  }
  return th.obj;
}

/** Thread のメソッド（start・join・getName・setName・isAlive・run）。当てはまらなければ undefined */
function* threadMethod(obj, name, args, node, rt, d, callDepth) {
  const th = obj.__thread;
  switch (name) {
    case 'start': rt.threads.start(th, node.loc); return VOID;
    case 'join': yield* rt.threads.join(th, args.length ? Number(asLong(args[0])) : null, node.loc); return VOID;
    case 'getName': return makeString(th.name);
    case 'setName': {
      if (args[0] === null) throw new JavaError('NullPointerException', 'name cannot be null', node.loc);
      th.name = args[0].s;
      if (rt.threads.flowsOn) rt.recorder.updateFlow();
      return VOID;
    }
    case 'isAlive': return th.state !== 'new' && th.state !== 'done';
    case 'run': yield runOfThread(obj, th, rt, d, callDepth, node.loc); return VOID;
  }
  return undefined;
}

/** AtomicInteger のメソッド。操作は同期として扱う（データ競合の候補にしない）。当てはまらなければ undefined */
function atomicMethod(obj, name, args, rt) {
  const f = obj.fields;
  const old = f.value;
  const set = (v) => { noteHeapWrite(); f.value = v | 0; };
  let r;
  switch (name) {
    case 'get': case 'intValue': r = old; break;
    case 'toString': r = makeString(String(old)); break;
    case 'set': set(args[0]); r = VOID; break;
    case 'incrementAndGet': set(old + 1); r = f.value; break;
    case 'getAndIncrement': set(old + 1); r = old; break;
    case 'decrementAndGet': set(old - 1); r = f.value; break;
    case 'getAndDecrement': set(old - 1); r = old; break;
    case 'addAndGet': set(old + args[0]); r = f.value; break;
    case 'getAndAdd': set(old + args[0]); r = old; break;
    case 'getAndSet': set(args[0]); r = old; break;
    case 'compareAndSet': r = old === args[0]; if (r) set(args[1]); break;
    default: return undefined;
  }
  rt.threads.atomic(obj);
  return r;
}

// ── スレッドの段階 2（ADR-023 追記）：wait／notify、プール、Future、CountDownLatch、ReentrantLock ─────────

const MONITOR_METHODS = new Set(['wait', 'notify', 'notifyAll']);
const CONCURRENT_CLASSES = new Set([ExecutorServiceClass, FutureClass, CountDownLatchClass, ReentrantLockClass]);

/** obj.wait()・wait(ミリ秒)・notify()・notifyAll()：obj の鍵（synchronized と同じ鍵）を持っているときだけ */
function* monitorMethod(o, name, args, loc, rt) {
  const obj = o.lockKey ?? o;   // Main.class.wait()（ADR-030）
  const lname = lockName(obj, rt);
  if (name === 'wait') {
    yield* rt.threads.wait(obj, lname, args.length ? Number(asLong(args[0])) : null, loc);
    return undefined;
  }
  rt.threads.notify(obj, lname, name === 'notifyAll', loc);
  return undefined;
}

/**
 * コレクションの中身の読み書きを、データ競合の候補として知らせるときの名前（変数の列の名前と同じ：ローカル変数は名前、
 * フィールドは Main.list・Counter.items）。名前で書いていない受け手（メソッドの戻り値など）は null（知らせない）
 */
function collectionLabel(o, env, rt) {
  if (o?.type !== 'Identifier') return null;
  if (localScope(o.name, env)) return o.name;
  const ctx = ctxOf(env);
  if (!ctx.cls) return null;
  const f = fieldInScope(ctx, o.name, rt);
  if (!f) return null;
  return f.isStatic ? staticKey(f.cls, o.name) : f.obj ? `${f.obj.cls.name}.${o.name}` : null;
}

/** 時間と単位（awaitTermination(1, TimeUnit.SECONDS) など）を、仮の時計のミリ秒にする */
function unitMillis(amount, unit, loc) {
  if (unit === null) throw new JavaError('NullPointerException', null, loc);
  return Number(asLong(amount)) * TIME_UNITS[unit.__enum.name];
}

/** Executors.newFixedThreadPool(上限)・newSingleThreadExecutor() */
function newPoolObject(n, rt, single) {
  if (n <= 0) throw new JavaError('IllegalArgumentException', null);
  const obj = makeObject(ExecutorServiceClass);
  const pool = rt.threads.newPool(n);
  pool.obj = obj;
  pool.single = single;
  pool.loc = rt.callSite?.loc ?? null;   // 作った所（ライブラリの PoolNotShutdown の error.line。ADR-023 追記）
  Object.defineProperty(obj, '__pool', { value: pool, enumerable: false });
  syncPool(obj);
  return obj;
}

const poolState = (p) => (p.terminated ? 'Terminated' : p.shutdown ? 'Shutting down' : 'Running');

/** プールの画面のためのフィールド（本物の toString の中身と同じ数） */
function syncPool(obj) {
  const p = obj.__pool;
  noteHeapWrite();
  obj.fields.state = makeString(poolState(p));
  obj.fields.poolSize = p.workers.length;
  obj.fields.queuedTasks = p.tasks.length;
  obj.fields.completedTasks = p.completed;
}

/** Future の画面のためのフィールド（state は本物の toString の言葉、result は結果か例外） */
function syncFuture(obj, rt) {
  const f = obj.__future;
  noteHeapWrite();
  obj.fields.state = makeString(f.state === 'done' ? 'Completed normally' : f.state === 'failed' ? 'Completed exceptionally' : 'Not completed');
  obj.fields.result = f.state === 'done' ? f.value : f.state === 'failed' ? toJavaException(f.exc) : null;
}

/** 本物の toString（プール・Future・CountDownLatch・ReentrantLock）。当てはまらなければ null */
function concurrentString(o, rt) {
  const at = () => `@${identityHash(o, rt).toString(16)}`;
  if (o.cls === ExecutorServiceClass) {
    const p = o.__pool;
    if (p.single) return `java.util.concurrent.Executors$AutoShutdownDelegatedExecutorService${at()}`;
    const active = p.workers.filter(w => w.job).length;
    return `java.util.concurrent.ThreadPoolExecutor${at()}[${poolState(p)}, pool size = ${p.workers.length}, active threads = ${active}, queued tasks = ${p.tasks.length}, completed tasks = ${p.completed}]`;
  }
  if (o.cls === FutureClass) {
    const f = o.__future;
    const st = f.state === 'done' ? 'Completed normally' : f.state === 'failed' ? `Completed exceptionally: ${throwableString(toJavaException(f.exc))}` : 'Not completed';
    return `java.util.concurrent.FutureTask${at()}[${st}]`;
  }
  if (o.cls === CountDownLatchClass) return `java.util.concurrent.CountDownLatch${at()}[Count = ${o.__latch.count}]`;
  if (o.cls === ReentrantLockClass) {
    // トレースの値の写し（ライブラリの repr）は鍵の表に載っていないので、写したフィールド owner（持っているスレッドの名前）で読む
    const owner = rt.threads?.lockOwner(o)?.name ?? o.fields.owner?.s ?? null;
    return `java.util.concurrent.locks.ReentrantLock${at()}[${owner ? `Locked by thread ${owner}` : 'Unlocked'}]`;
  }
  return null;
}

/** プール・Future・CountDownLatch・ReentrantLock のメソッド。当てはまらなければ undefined */
function* concurrentMethod(obj, name, args, node, rt) {
  const loc = node.loc;
  const T = rt.threads;
  if (obj.cls === ExecutorServiceClass) {
    const p = obj.__pool;
    switch (name) {
      case 'submit': case 'execute': {
        const task = args[0];
        if (task === null) throw new JavaError('NullPointerException', null, loc);
        // Callable（値を返す）か Runnable か：静的な検査が付けた印（ラムダ式の本体が値を返すか。javac と同じ）
        const call = node.taskKind === 'call' ? 'call' : 'run';
        const f = name === 'submit' ? T.newFuture() : null;
        let fobj = null;
        if (f) {
          fobj = makeObject(FutureClass);
          Object.defineProperty(fobj, '__future', { value: f, enumerable: false });
          f.obj = fobj;
          syncFuture(fobj, rt);
        }
        const job = {
          future: f,
          *run() {
            const v = yield callFunctional(task, [], rt, 0, 0, loc, call);
            return call === 'call' ? v : null;
          },
        };
        if (!T.submit(p, job, loc)) {
          throw new JavaError('RejectedExecutionException', `Task ${f ? `java.util.concurrent.FutureTask@${identityHash(fobj, rt).toString(16)}[Not completed]` : stringOf(task, rt)} rejected from ${stringOf(obj, rt)}`, loc);
        }
        syncPool(obj);
        return f ? fobj : VOID;
      }
      case 'shutdown': T.shutdown(p); syncPool(obj); return VOID;
      case 'isShutdown': return p.shutdown;
      case 'isTerminated': return p.terminated;
      case 'awaitTermination': {
        const r = yield* T.awaitTermination(p, unitMillis(args[0], args[1], loc), loc);
        return r;
      }
      // close()（JDK 19 から。try (資源) の終わりにも呼ばれる）：shutdown して、みな終わるまで待つ
      case 'close': T.shutdown(p); syncPool(obj); yield* T.awaitTermination(p, null, loc); return VOID;
    }
    return undefined;
  }
  if (obj.cls === FutureClass) {
    const f = obj.__future;
    switch (name) {
      case 'get': {
        const r = yield* T.futureGet(f, args.length ? unitMillis(args[0], args[1], loc) : null, loc);
        if (r.timedOut) throw new JavaError('TimeoutException', null, loc);
        if (f.state === 'failed') {
          const cause = toJavaException(f.exc);
          const ee = makeThrowable(BUILTIN_CLASSES.get('ExecutionException'), throwableString(cause));
          Object.defineProperty(ee, '__cause', { value: cause, enumerable: false });
          throw new JThrow(ee, loc);
        }
        return f.value;
      }
      case 'isDone': return f.state === 'done' || f.state === 'failed';
    }
    return undefined;
  }
  if (obj.cls === CountDownLatchClass) {
    const l = obj.__latch;
    switch (name) {
      case 'countDown': T.countDown(l); noteHeapWrite(); obj.fields.count = l.count; return VOID;
      case 'getCount': return BigInt(l.count);
      case 'await': {
        const r = yield* T.await(l, args.length ? unitMillis(args[0], args[1], loc) : null, loc);
        return args.length ? r : VOID;
      }
    }
    return undefined;
  }
  if (obj.cls === ReentrantLockClass) {
    const lname = lockName(obj, rt);
    const sync = () => { noteHeapWrite(); obj.fields.owner = T.lockOwner(obj) ? makeString(T.lockOwner(obj).name) : null; };
    switch (name) {
      case 'lock': yield* T.rlock(obj, lname, loc); sync(); return VOID;
      case 'unlock': T.runlock(obj, loc); sync(); return VOID;
      case 'tryLock': { const r = T.tryLock(obj, lname); sync(); return r; }
      case 'isLocked': return T.lockOwner(obj) !== null;
      case 'isHeldByCurrentThread': return T.lockOwner(obj) === T.cur;
      case 'getHoldCount': return T.lockOwner(obj) === T.cur ? T.locks.get(obj).count : 0;
    }
    return undefined;
  }
  return undefined;
}

/** ラムダ式の本体を、新しいフレーム（名前は lambda）で実行する。とらえた変数は、フレームのローカル変数になる */
function* callLambda(fn, args, rt, depth, callDepth, loc) {
  if (callDepth + 1 > MAX_CALL_DEPTH) throw new JavaError('StackOverflowError', null, loc);
  const { node, captured } = fn;
  const frame = { name: 'lambda', loc: loc || { line: 0, column: 0 }, args: null, callId: 0, varTypes: {}, globalTypes: rt.globalTypes };
  const ctx = { ...fn.ctx, frame };
  const fenv = new JScope(rt.global, 'function', ctx);
  for (const [n, t, v] of captured) declare(fenv, n, t, v);
  const types = node.paramTypes ?? [];
  const vals = args.map((a, i) => assignConvert(a, types[i] ?? undefined));
  node.params.forEach((p, i) => declare(fenv, p.name, types[i] ?? undefined, vals[i]));
  rt.callCount += 1;
  frame.args = vals.map(a => cloneValue(a));
  frame.callId = rt.callCount;
  rt.recorder.pushFrame(frame, fenv);
  let v;
  try {
    // 式だけの本体は LambdaBody で包む（本体が呼び出しの式でも、「人」のステップが本体の始まりに止まる）
    if (node.expression && !node.bodyNode) {
      Object.defineProperty(node, 'bodyNode', { value: { type: 'LambdaBody', body: node.body, loc: node.body.loc, end: node.body.end, range: node.body.range }, enumerable: false });
    }
    const r = yield evaluate(node.expression ? node.bodyNode : node.body, fenv, rt, depth, callDepth + 1);
    v = node.expression ? r : r instanceof ReturnSignal ? r.value : undefined;
  } finally {
    rt.recorder.popFrame();
  }
  const ret = node.returnType;
  if (ret === 'void') return undefined;
  return ret ? assignConvert(v, ret) : v;
}

/**
 * 総称メソッド・総称クラスのメソッドのフレームの名前と、型パラメータ → 実際の型の表（ADR-015）。
 * 総称メソッドは、静的な検査が呼び出しの式に付けた型引数（推論したものも含む）で、名前を <Integer>max にする。
 * 総称クラスのメソッドは、受け手のオブジェクトを作ったときの型（Box<String>）から表を作り、コンストラクタの名前を Box<String> にする。
 * 総称でなければ null
 */
function genericFrame(m, target, call) {
  // 受け手のオブジェクトの型を、メソッドを書いたクラスとして見る（IntBox の get() は Box<Integer>。ADR-025）
  const own = target?.cls && target.cls !== m.cls && !m.static ? superView(target.cls, m.cls, target.jtype ?? target.cls.name) : target?.jtype;
  const cmap = !m.static && m.cls.typeParams?.length ? classTypeMap(m.cls.typeParams, own ?? m.cls.name) : null;
  const mmap = m.typeParams?.length ? call?.typeArgMap ?? null : null;
  if (!cmap && !mmap) return null;
  let name = m.name;
  if (m.kind === 'constructor') name = showType(own ?? m.name);
  else if (mmap) name = `${showArgs(m.typeParams.map(tp => mmap[tp.name]))}${m.name}`;
  return { name, map: { ...cmap, ...mmap } };
}

/**
 * 呼び出しの式に静的な検査が付けた型引数（{ T: 'Integer' }）を、呼んだ側のフレームの表で置き換える
 * （総称メソッドの中から max(best, x) と呼ぶと、印は { T: 'T' }。呼んだ側の T が Integer なら Integer。ADR-015）
 */
function callInfo(node, env) {
  if (!node.typeArgMap) return null;
  const outer = ctxOf(env).tmap;
  return { typeArgMap: outer ? Object.fromEntries(Object.entries(node.typeArgMap).map(([k, v]) => [k, substType(v, outer)])) : node.typeArgMap };
}

/** ユーザーのメソッド・コンストラクタを呼ぶ */
export function* callMethod(m, target, args, rt, depth, callDepth, loc, call = null) {
  if (callDepth + 1 > MAX_CALL_DEPTH) throw new JavaError('StackOverflowError', null, loc);
  // フレームに「変数名 → 宣言の型」の表（varTypes）を持たせる。画面がコールスタック・メモリのビューで
  // int x のように型を表示する（言語プロファイルの varType。ADR-002 追記）。表は宣言のたびに足していく
  const g = genericFrame(m, target, call);
  const frame = { name: g?.name ?? m.name, loc: loc || { line: 0, column: 0 }, args: null, callId: 0, varTypes: {}, globalTypes: rt.globalTypes };
  const inner = m.cls.inner ? innerOf(target, m.cls) : null;   // 匿名クラス（ADR-028）・メソッドの中のクラス（ADR-036）のメソッド
  const ctx = { cls: m.cls, thisObj: target, method: m, frame, tmap: g?.map || inner?.tmap ? { ...inner?.tmap, ...g?.map } : null, closures: inner?.closures ?? null };
  const fenv = new JScope(rt.global, 'function', ctx);
  if (target) declare(fenv, 'this', target.cls?.anon ? target.cls.name : target.jtype ?? m.cls.name, target);
  if (inner) { const names = declareCaptured(fenv, inner, m.kind === 'constructor' ? new Set([...m.ownCaptures ?? [], ...m.cls.ownCaptures ?? []]) : m.ownCaptures); if (names.length) frame.captured = names; }
  const vals = args.map((a, i) => assignConvert(a, m.paramTypes[i]));
  m.params.forEach((p, i) => declare(fenv, p, m.paramTypes[i], vals[i]));
  const recorder = rt.recorder;
  // synchronized のメソッド：フレームを積む前に鍵（this、static はクラス）を取る。取れなければ、呼んだ所で待つ（ADR-023）
  const lockKey = m.node?.modifiers?.includes('synchronized') ? (m.static ? m.cls : target) : null;
  if (lockKey) yield* rt.threads.lock(lockKey, lockName(lockKey, rt), loc);
  rt.callCount += 1;
  frame.args = vals.map(a => cloneValue(a));
  frame.callId = rt.callCount;
  recorder.pushFrame(frame, fenv);
  let result;
  try {
    if (m.kind === 'constructor') {
      const first = m.body.body[0];
      const explicit = first?.type === 'ExpressionStatement' && first.expression.constructorCall;
      if (!explicit) {
        // 暗黙の super()：上のクラスのコンストラクタ、続いてこのクラスのフィールドの初期化子
        yield construct(m.cls.superClass, target, [], rt, depth, callDepth + 1, loc);
        yield runInstanceInits(ctx, fenv, rt, depth, callDepth + 1);
      }
    }
    result = yield evaluate(m.body, fenv, rt, depth, callDepth + 1);
    // record のコンパクトな（と書かなかった）コンストラクタ：本体のあとで、引数の今の値を成分のフィールドに入れる（ADR-020）
    if (m.node?.recordInit) {
      noteHeapWrite();
      for (const c of m.cls.record) target.fields[c.name] = fenv.bindings.get(c.name);
    }
  } finally {
    recorder.popFrame();
    if (lockKey) rt.threads.unlock(lockKey);
  }
  if (result instanceof ReturnSignal) return m.returnType ? assignConvert(result.value, m.returnType) : undefined;
  return undefined;
}

// ── 演算 ──────────────────────────────────────────────────────────────────────

const divZero = (loc) => new JavaError('ArithmeticException', '/ by zero', loc);

/** 数の昇格：2 項の演算の型 */
function promote(a, b) {
  if (isDouble(a) || isDouble(b)) return 'double';
  if (isLong(a) || isLong(b)) return 'long';
  return 'int';
}
const asLong = (v) => (isLong(v) ? v : BigInt(num(v)));

const concat = (a, b, rt) => makeString(stringOf(a, rt) + stringOf(b, rt));

export function binop(op, a, b, loc, rt) {
  if (op === '+' && (isString(a) || isString(b))) return concat(a, b, rt);
  if (op === '==' || op === '!=') {
    let eq;
    if (isNumeric(a) && isNumeric(b)) {
      const t = promote(a, b);
      eq = t === 'long' ? asLong(a) === asLong(b) : num(a) === num(b);
    } else eq = a === b;
    return op === '==' ? eq : !eq;
  }
  if (isBool(a) && isBool(b) && (op === '&' || op === '|' || op === '^')) {
    return op === '&' ? a && b : op === '|' ? a || b : a !== b;
  }
  if (!isNumeric(a) || !isNumeric(b)) {
    throw compileError(`演算子「${op}」は ${typeName(a)} と ${typeName(b)} の組み合わせには使えません`, loc, `bad operand types for binary operator '${op}'`);
  }
  if (op === '<<' || op === '>>' || op === '>>>') {
    const cnt = Number(asLong(b) & 63n);
    if (isLong(a)) {
      const c = BigInt(cnt & 63);
      if (op === '<<') return BigInt.asIntN(64, a << c);
      if (op === '>>') return a >> c;
      return BigInt.asIntN(64, BigInt.asUintN(64, a) >> c);
    }
    const x = num(a), c = cnt & 31;
    if (op === '<<') return x << c;
    if (op === '>>') return x >> c;
    return (x >>> c) | 0;
  }
  const t = promote(a, b);
  if (t === 'double') {
    const x = num(a), y = num(b);
    switch (op) {
      case '+': return makeDouble(x + y);
      case '-': return makeDouble(x - y);
      case '*': return makeDouble(x * y);
      case '/': return makeDouble(x / y);
      case '%': return makeDouble(x % y);
      case '<': return x < y;
      case '>': return x > y;
      case '<=': return x <= y;
      case '>=': return x >= y;
    }
  } else if (t === 'long') {
    const x = asLong(a), y = asLong(b);
    const w = (v) => BigInt.asIntN(64, v);
    switch (op) {
      case '+': return w(x + y);
      case '-': return w(x - y);
      case '*': return w(x * y);
      case '/': if (y === 0n) throw divZero(loc); return w(x / y);
      case '%': if (y === 0n) throw divZero(loc); return w(x % y);
      case '&': return x & y;
      case '|': return x | y;
      case '^': return x ^ y;
      case '<': return x < y;
      case '>': return x > y;
      case '<=': return x <= y;
      case '>=': return x >= y;
    }
  } else {
    const x = num(a), y = num(b);
    switch (op) {
      case '+': return (x + y) | 0;
      case '-': return (x - y) | 0;
      case '*': return Math.imul(x, y);
      case '/': if (y === 0) throw divZero(loc); return (x / y) | 0;
      case '%': if (y === 0) throw divZero(loc); return (x % y) | 0;
      case '&': return x & y;
      case '|': return x | y;
      case '^': return x ^ y;
      case '<': return x < y;
      case '>': return x > y;
      case '<=': return x <= y;
      case '>=': return x >= y;
    }
  }
  throw compileError(`演算子「${op}」は ${typeName(a)} と ${typeName(b)} の組み合わせには使えません`, loc, `bad operand types for binary operator '${op}'`);
}

function unop(op, v, loc) {
  switch (op) {
    case '!':
      if (!isBool(v)) break;
      return !v;
    case '-':
      if (isDouble(v)) return makeDouble(-v.v);
      if (isLong(v)) return BigInt.asIntN(64, -v);
      if (isNumeric(v)) return (-num(v)) | 0;
      break;
    case '+':
      if (isChar(v)) return v.code;
      if (isNumeric(v)) return v;
      break;
    case '~':
      if (isLong(v)) return ~v;
      if (isInt(v) || isChar(v)) return ~num(v);
      break;
  }
  throw compileError(`演算子「${op}」は ${typeName(v)} には使えません`, loc, `bad operand type ${typeName(v)} for unary operator '${op}'`);
}

/** 要素の型 a の配列は、要素の型 b の配列でもあるか（Integer[] は Object[]・Number[]。int[] は int[] だけ） */
function elemSubtype(a, b, rt) {
  const x = baseType(a), y = baseType(b);
  if (x === y) return !isArrayType(a) || !isArrayType(b) || elemSubtype(elemTypeOf(a), elemTypeOf(b), rt);
  if (isPrimitiveType(a) || isPrimitiveType(b)) return false;
  if (y === 'Object') return true;
  if (isArrayType(a) || isArrayType(b)) return isArrayType(a) && isArrayType(b) && elemSubtype(elemTypeOf(a), elemTypeOf(b), rt);
  if (y === 'Number') return /^(Integer|Long|Double|Short|Byte|BigInteger)$/.test(x);
  if (y === 'Comparable' && (x === 'String' || x === 'BigInteger' || BOXES[x])) return true;
  const k = rt?.classes.get(x) ?? BUILTIN_CLASSES.get(x);
  // 実行時の型の表にない組（List と ArrayList の配列など）は確かめずに通す
  return k ? isSubtypeName(k, y) : !(x === 'String' || BOXES[x]);
}

/** 値が型 t のインスタンスか（instanceof・キャスト） */
function instanceOf(v, t, rt = null) {
  if (v === null) return false;
  if (isArrayType(t)) return isArray(v) && (v.__jelem === undefined || elemSubtype(v.__jelem, elemTypeOf(t), rt));
  t = baseType(t);
  if (t === 'Object') return true;
  if (t === 'Iterable' && (isList(v) || isSet(v))) return true;   // コレクションは Iterable（ADR-021）
  // リストの印 __jlist の種類（ADR-007・ADR-019）。ArrayList は List.of・toList() の値も含めてきた（ADR-007）
  if (t === 'ArrayList') return isList(v) && !QUEUE_KINDS.has(v.__jlist) && v.__jlist !== 'Arrays.asList';   // Arrays.asList は別のクラス（ADR-024）
  if (t === 'List') return isList(v) && !NON_LIST_KINDS.has(v.__jlist);
  if (QUEUE_KINDS.has(t)) return isList(v) && v.__jlist === t;
  if (t === 'Queue') return isList(v) && /^(LinkedList|ArrayDeque|PriorityQueue)$/.test(v.__jlist);
  if (t === 'Deque') return isList(v) && /^(LinkedList|ArrayDeque)$/.test(v.__jlist);
  if (t === 'Map' || t === 'Set' || t === 'Collection' || t === 'Entry') {
    return t === 'Map' ? isMap(v) : t === 'Set' ? isSet(v) : t === 'Entry' ? isEntry(v) : isList(v) || isSet(v);
  }
  if ((t === 'SimpleEntry' || t === 'SimpleImmutableEntry') && isEntry(v)) return v.__jentryKind === t;   // AbstractMap の中のクラス（ADR-039）
  if (MAP_KINDS.has(t)) return isMap(v) && (v.kind === t || (t === 'HashMap' && v.kind === 'LinkedHashMap'));
  if (SET_KINDS.has(t)) return isSet(v) && (v.__jset === t || (t === 'HashSet' && v.__jset === 'LinkedHashSet'));
  if (t === 'StringBuilder') return isStringBuilder(v);
  if (BOXES[t]) return argDistance(v, BOXES[t]) === 0;
  if (isBigInteger(v)) return /^(BigInteger|Number|Comparable)$/.test(t);   // ADR-037
  if (isTime(v)) return t === v.kind || (t === 'Comparable' && !/^(Period|DateTimeFormatter)$/.test(v.kind));   // ADR-038
  if (t === 'Number') return isNumeric(v) && !isChar(v);   // Integer・Long・Double など（ADR-026）
  if (t === 'String') return isString(v);
  if (t === 'Comparable' && (isString(v) || isNumeric(v) || isBool(v))) return true;   // (Comparable<String>) x（ADR-032）
  if (isJObject(v)) return isSubtypeName(v.cls, t);
  if (isLambda(v)) {
    const own = lambdaIface(v), cls = rt?.classes.get(own) ?? BUILTIN_CLASSES.get(own);
    return cls ? isSubtypeName(cls, t) : own === null || own === t;
  }
  return false;
}
/** ラムダ式・メソッド参照の値の型（入れた先のインターフェースの名前。ADR-031）。分からなければ null。組み込みのメソッドが作る値は Comparator */
const lambdaIface = (f) => f.__fn.iface ?? (f.__fn.node ? f.__fn.node.fnType ?? null : 'Comparator');

/**
 * ラッパー型の値どうしの ==（参照の比較）。自動ボクシングは valueOf を使い、Integer・Long・Short・Byte は -128〜127、
 * Character は 0〜127、Boolean はいつも同じ箱を返す。Double はいつも新しい箱。
 * 同じ箱を 2 つの変数で指す場合（Integer y = x;）は、本物は true だが、ここでは値の箱を持たないので上の規則で決める
 */
function boxedSame(a, b, type) {
  if (a === null || b === null) return a === b;
  switch (type) {
    case 'Boolean': return a === b;
    case 'Character': return a.code === b.code && a.code <= 127;
    case 'Integer': case 'Short': case 'Byte': return a === b && a >= -128 && a <= 127;
    case 'Long': return a === b && a >= -128n && a <= 127n;
  }
  return false;
}

/** 定数式か（リテラルと、その演算・キャストだけでできた式。final の変数は Phase 0 では数えない） */
function isConstantExpression(n) {
  if (n.constant !== undefined) return n.constant;
  let c;
  switch (n.type) {
    case 'Literal': c = n.jtype !== 'null' && n.jtype !== 'Class'; break;
    case 'BinaryExpression': case 'LogicalExpression': c = isConstantExpression(n.left) && isConstantExpression(n.right); break;
    case 'UnaryExpression': c = n.operator !== '++' && n.operator !== '--' && isConstantExpression(n.argument); break;
    case 'CastExpression': c = (isPrimitiveType(n.targetType) || n.targetType === 'String') && isConstantExpression(n.argument); break;
    case 'ConditionalExpression': c = isConstantExpression(n.test) && isConstantExpression(n.consequent) && isConstantExpression(n.alternate); break;
    default: c = false;
  }
  Object.defineProperty(n, 'constant', { value: c, enumerable: false });
  return c;
}

// ── 初期化子・配列 ────────────────────────────────────────────────────────────

const castError = (v, to, loc) => new JavaError('ClassCastException', `class ${runtimeClassName(v)} cannot be cast to class ${to}`, loc);

/** 変数の初期化子を評価する（配列の初期化子 { … } の要素の型は、パーサーが宣言の型から決めてある） */
function* evalInit(init, env, rt, d, callDepth) {
  return yield evaluate(init, env, rt, d, callDepth);
}

function newArray(elemType, sizes, level) {
  const n = sizes[level];
  if (n < 0) throw new JavaError('NegativeArraySizeException', String(n));
  const items = [];
  for (let i = 0; i < n; i++) {
    items.push(level + 1 < sizes.length ? newArray(elemTypeOf(elemType), sizes, level + 1) : defaultValue(elemType));
  }
  return makeArray(elemType, items);
}

// ── try の後始末 ──────────────────────────────────────────────────────────────

/**
 * try の本体で例外が起きたあと、トレースを整える（JSInterpreter の _trimFailedTryBlock・PyVisualizer と同じ方式）。
 * ① 末尾の、完了した子を持たない enter を除き、② 残った enter の matchIdx を catch の先頭（trace.length）にする。
 */
function trimFailedTry(trace, start) {
  if (trace.length <= start) return;
  let tail = trace.length - 1;
  while (tail >= start && trace[tail].matchIdx === -1) tail--;
  trace.length = tail + 1;
  for (let j = start; j < trace.length; j++) if (trace[j].matchIdx === -1) trace[j].matchIdx = trace.length;
}

// ── try (資源)（ADR-020） ──────────────────────────────────────────────────────

/**
 * 資源 i から先を用意して本体を実行し、資源 i を close() する（JLS 14.20.3.1 の展開と同じ）。
 * 本体（とその内側の資源の close()）が例外で終わったら、close() の例外はその例外の抑えた例外（getSuppressed()）にする
 */
function* withResources(node, i, renv, rt, d, callDepth) {
  const ev = (n) => evaluate(n, renv, rt, d, callDepth);
  if (i === node.resources.length) return yield ev(node.block);
  const res = node.resources[i];
  let r;
  if (res.type === 'VariableDeclaration') {
    yield ev(res);
    r = renv.bindings.get(res.declarations[0].id.name);
  } else r = yield ev(res);
  const rec = rt.recorder;
  const traceStart = rec.trace.length;
  const savedCurEnv = rec.curEnv;
  const savedStack = rec.callStack.length;
  let result;
  try {
    result = yield* withResources(node, i + 1, renv, rt, d, callDepth);
  } catch (err) {
    const exc = toJavaException(err);
    if (!exc || r === null) throw err;
    // 例外で抜けたフレームと途中の式のイベントを片づけてから close() を呼ぶ（catch と同じ）
    trimFailedTry(rec.trace, traceStart);
    rec.invalidate();
    rec.curEnv = savedCurEnv;
    while (rec.callStack.length > savedStack) rec.popFrame();
    const s2 = rec.trace.length, e2 = rec.curEnv, k2 = rec.callStack.length;
    try {
      yield* closeResource(r, res, renv, rt, d, callDepth);
    } catch (err2) {
      const sup = toJavaException(err2);
      if (!sup) throw err2;
      trimFailedTry(rec.trace, s2);
      rec.invalidate();
      rec.curEnv = e2;
      while (rec.callStack.length > k2) rec.popFrame();
      addSuppressed(exc, sup);
    }
    throw err;
  }
  if (r !== null) yield* closeResource(r, res, renv, rt, d, callDepth);
  return result;
}

/**
 * 資源の close() を呼ぶ。呼び出しを、資源の名前の所の ResourceClose のイベントとして記録する（メソッドの呼び出しと同じく、
 * 「人」のステップが入る・戻る所に止まる。戻った所では、資源の変数が見える。ADR-020）
 */
function* closeResource(r, res, env, rt, d, callDepth) {
  const node = res.closeNode;
  const call = { loc: node.loc, callee: { loc: node.loc, object: res }, arguments: [] };
  // 入れ子の駆動役でなく、この駆動役で呼ぶ（close() の中で止まれる。ExecutorService の close() はプールの終わりを待つ。ADR-023 段階 2）
  const tok = rt.recorder.enter(node, env, d, callDepth);
  const v = yield invokeOn(r, 'close', [], call, env, rt, d + 1, callDepth);
  rt.recorder.exit(tok, v);
  return v;
}

/** 例外の抑えた例外（Throwable.addSuppressed。フィールドとしては見せない） */
function addSuppressed(exc, sup) {
  if (!exc.__suppressed) Object.defineProperty(exc, '__suppressed', { value: [], enumerable: false });
  exc.__suppressed.push(sup);
}

// ── 自作の Iterable の拡張 for（ADR-021） ───────────────────────────────────────

/** Iterable の既定の forEach：iterator() を呼び、要素ごとに fn を呼ぶ（自作のクラス・ラムダ式の値。ADR-021・ADR-031） */
function iterableForEach(obj, fn, node, env, rt, d, callDepth) {
  const site = (o, nm) => drive(invokeOn(o, nm, [], { loc: node.loc, callee: { loc: node.loc }, arguments: [] }, env, rt, d, callDepth));
  const it = site(obj, 'iterator');
  if (it === null) throw npe(node.loc);
  while (site(it, 'hasNext')) rt.bctx.call(fn, [site(it, 'next')], 'accept');
  return undefined;
}

/** 拡張 for の右の式の静的な型が、配列・コレクションでない（自作の Iterable・Iterable<T>）か */
const iterableStatic = (node) => !!node.iterableUser;

/**
 * 自作の Iterable の値を拡張 for で回す。iterator()・hasNext()・next() の 1 回ずつを、右の式の位置の IteratorCall の
 * イベントとして記録する（メソッドの呼び出しと同じく「人」のステップが入る・戻る所に止まる。ADR-020 の ResourceClose と同じ作り）
 */
function* forOfIterable(node, coll, env, rt, d, callDepth) {
  if (!node.iteratorCall) {
    Object.defineProperty(node, 'iteratorCall', { value: { type: 'IteratorCall', loc: node.right.loc, end: node.right.end, range: node.right.range }, enumerable: false });
  }
  const call = (obj, name, desc) => {
    if (obj === null) throw npeAt(node.right.loc, `Cannot invoke "${desc}"`, null, env, rt);
    const site = { loc: node.right.loc, callee: { loc: node.right.loc, object: node.right }, arguments: [] };
    return rt.recorder.record(node.iteratorCall, env, d, callDepth, () => drive(invokeOn(obj, name, [], site, env, rt, d + 1, callDepth)));
  };
  const it = call(coll, 'iterator', 'java.lang.Iterable.iterator()');
  const binding = { type: 'LoopBinding', loc: node.left.loc, end: node.left.end };
  const t = node.varType === 'var' ? undefined : node.varType;
  while (call(it, 'hasNext', 'java.util.Iterator.hasNext()')) {
    const v = call(it, 'next', 'java.util.Iterator.next()');
    const ienv = new JScope(env, 'block');
    rt.recorder.record(binding, ienv, d, callDepth, () => {
      if (v === null && t && isPrimitiveType(t)) {
        const boxed = boxType(t);
        throw npe(node.right.loc, `Cannot invoke "java.lang.${boxed}.${BOXES[boxed] ?? t}Value()" because the return value of "java.util.Iterator.next()" is null`);
      }
      const vt = t ?? (v === null ? 'Object' : isJObject(v) && v.jtype ? v.jtype : typeName(v));
      declare(ienv, node.left.name, vt, t ? assignConvert(v, t) : v);
      return ienv.bindings.get(node.left.name);
    });
    const c = loopControl(yield evaluate(node.body, ienv, rt, d, callDepth), node);
    if (c === 'break') break;
    if (c && c !== 'next') return c;
  }
  return undefined;
}

// ── 評価 ──────────────────────────────────────────────────────────────────────

/**
 * @param {object} node
 * @param {JScope} env
 * @param {object} rt createRuntime() の戻り値
 */
/** 文にそのラベルが付いているか（ラベル: 文。ADR-027） */
const hasLabel = (node, name) => !!node.labels?.some(l => l.name === name);

/**
 * ループの本体の結果の扱い（ADR-027）：'break'（このループを抜ける）・'next'（次の回へ）・外へ渡す合図・null（ふつうに終わった）。
 * ラベルなしの break・continue はいちばん内側のループのもの、ラベルつきはそのラベルの付いたループのもの
 */
function loopControl(r, node) {
  if (!isSignal(r)) return null;
  if (r instanceof BreakSignal) return !r.label || hasLabel(node, r.label) ? 'break' : r;
  if (r instanceof ContinueSignal) return !r.label || hasLabel(node, r.label) ? 'next' : r;
  return r;
}

export function* evaluate(node, env, rt, depth = 0, callDepth = 0) {
  if (!node) return undefined;
  if (node.type === 'LocalClassDeclaration') return declareLocalClass(rt.classes.get(node.name), env);   // 実行する命令のない文なので、記録しない（ADR-036）
  // 型の名前（System・Math・クラス名）と、そこから組み込みのオブジェクトを取り出すだけの参照（System.out）は、
  // Java では値を持つ式ではないので記録しない（式評価のビューで class System と置き換わらないように。ADR-003 追記）
  if (isTypeReference(node, env, rt)) return yield* _eval(node, env, rt, depth, callDepth);
  // 記録は enter と exit で _eval をはさむ（例外で終わったときは exit を記録しない。共通コアの record と同じ）
  const tok = rt.recorder.enter(node, env, depth, callDepth);
  const v = yield* _eval(node, env, rt, depth, callDepth);
  rt.recorder.exit(tok, v);
  // ラベル: 文 の中からの break ラベル; は、その文の後へ抜ける（ループでない文も。ADR-027）
  if (node.labels && v instanceof BreakSignal && v.label && hasLabel(node, v.label)) return undefined;
  // 静的な検査が「ここで Integer などから取り出す」と印を付けた式が null なら、本物と同じく intValue() の呼び出しの
  // NullPointerException（int c = map.get(w); の形。ADR-009）
  if (v === null && node.unboxFrom) throw unboxNpe(node.unboxFrom, node, env, rt);
  return v;
}

/** null の Integer などを取り出そうとしたときの NullPointerException（"java.lang.Integer.intValue()" を呼べない） */
function unboxNpe(boxed, node, env, rt) {
  return npeAt(node.loc, `Cannot invoke "java.lang.${boxed}.${BOXES[boxed]}Value()"`, node, env, rt);
}

/** 型の名前（変数・フィールドでない、クラス・組み込みのクラスの名前）か */
function isTypeName(node, env, rt) {
  if (node.type !== 'Identifier') return false;
  const name = node.name;
  if (localScope(name, env)) return false;
  const ctx = ctxOf(env);
  if (fieldInScope(ctx, name, rt)) return false;
  return rt.classes.has(name) || rt.builtins.has(name) || BUILTIN_CLASSES.has(name);
}

/** 記録しない参照：型の名前と、組み込みのクラスの組み込みのオブジェクト（System.out） */
function isTypeReference(node, env, rt) {
  if (node.type === 'Identifier') return isTypeName(node, env, rt);
  if (node.type === 'MemberExpression' && !node.computed && isTypeName(node.object, env, rt)) {
    const b = rt.builtins.get(node.object.name);
    return !!b && isBuiltin(b.members[node.property.name]);
  }
  return false;
}

function* _eval(node, env, rt, depth, callDepth) {
  const d = depth + 1;
  // 子の評価（ジェネレーター）。`yield ev(子)` で駆動役に渡す
  const ev = (n, e = env) => evaluate(n, e, rt, d, callDepth);
  const evAll = function* (nodes) {
    const vs = [];
    for (const n of nodes) vs.push(yield ev(n));
    return vs;
  };

  switch (node.type) {
    case 'Program': {
      const mainCls = rt.classes.get(node.body[0]?.id.name);
      const main = mainCls && (mainCls.methods.get('main') ?? []).find(m => m.static && m.paramTypes.length === 1 && m.paramTypes[0] === 'String[]');
      if (!main) {
        throw compileError('最初のクラスに public static void main(String[] args) がありません',
          node.body[0]?.loc ?? node.loc, `error: can't find main(String[]) method in class: ${mainCls?.name ?? ''}`);
      }
      ensureInit(mainCls, rt);
      yield callMethod(main, null, [makeArray('String', [])], rt, d, callDepth, main.node.loc);
      return undefined;
    }

    case 'BlockStatement': {
      // メソッドの本体のブロックは、引数と同じスコープ（Java では本体で引数と同じ名前を宣言できない）
      const benv = node.methodBody ? env : new JScope(env, 'block');
      for (const s of node.body) {
        const r = yield ev(s, benv);
        if (isSignal(r)) return r;
      }
      return undefined;
    }
    case 'EmptyStatement': return undefined;
    case 'SynchronizedStatement': {
      // synchronized (式) { … }：式のオブジェクトの鍵を取ってから本体を実行し、抜けるとき（例外でも）に手放す（ADR-023）
      const o = yield ev(node.object);
      if (o === null) throw npeAt(node.loc, 'Cannot enter synchronized block', node.object, env, rt);
      const key = o.lockKey ?? o;   // Main.class は、static synchronized のメソッドと同じ鍵（ADR-030）
      yield* rt.threads.lock(key, lockName(key, rt), node.loc);
      try {
        return yield ev(node.body);
      } finally {
        rt.threads.unlock(key);
      }
    }
    case 'ExpressionStatement': return yield ev(node.expression);

    case 'VariableDeclaration': {
      for (const decl of node.declarations) {
        const name = decl.id.name;
        const old = localScope(name, env);
        if (old && !old.captured?.has(name)) {
          throw compileError(`変数 ${name} はすでに宣言されています`, decl.loc, `variable ${name} is already defined in method`);
        }
        let t = decl.varType;
        if (decl.init) {
          const v = yield evalInit(decl.init, env, rt, d, callDepth);
          if (t === 'var') t = isJObject(v) && v.jtype ? v.jtype : typeName(v);   // 総称クラスは Box<Integer>（ADR-015）
          declare(env, name, t, assignConvert(v, t));
        } else declare(env, name, t);
      }
      return undefined;
    }

    case 'IfStatement':
      if (yield ev(node.test)) return yield ev(node.consequent);
      return node.alternate ? yield ev(node.alternate) : undefined;

    case 'WhileStatement':
      while (yield ev(node.test)) {
        const c = loopControl(yield ev(node.body), node);
        if (c === 'break') break;
        if (c && c !== 'next') return c;
      }
      return undefined;

    case 'DoWhileStatement':
      do {
        const c = loopControl(yield ev(node.body), node);
        if (c === 'break') break;
        if (c && c !== 'next') return c;
      } while (yield ev(node.test));
      return undefined;

    case 'ForStatement': {
      const fenv = new JScope(env, 'block');
      if (node.init) yield ev(node.init, fenv);
      for (;;) {
        if (node.test && !(yield ev(node.test, fenv))) break;
        const c = loopControl(yield ev(node.body, fenv), node);
        if (c === 'break') break;
        if (c && c !== 'next') return c;
        if (node.update) yield ev(node.update, fenv);
      }
      return undefined;
    }

    case 'ForOfStatement': {
      const coll = yield ev(node.right);
      // 自作の Iterable：本物と同じく iterator() を呼び、各回に hasNext()・next() を呼ぶ（ADR-021）
      if (isLambda(coll) || (isJObject(coll) && isSubtypeName(coll.cls, 'Iterable'))) return yield* forOfIterable(node, coll, env, rt, d, callDepth);
      if (coll === null) {
        if (iterableStatic(node)) throw npeAt(node.right.loc, 'Cannot invoke "java.lang.Iterable.iterator()"', node.right, env, rt);
        throw npeAt(node.right.loc, 'Cannot read the array length', node.right, env, rt);
      }
      if (!Array.isArray(coll)) throw compileError('拡張 for 文（for (型 変数 : …)）で繰り返せるのは配列とリストだけです', node.right.loc, 'for-each not applicable to expression type');
      // 各回のループ変数への代入を LoopBinding として記録する（「人」のステップが各回で止まる。ADR-003）
      const binding = { type: 'LoopBinding', loc: node.left.loc, end: node.left.end };
      // 集合・マップの keySet などは、はじめの中身を順にたどる。途中で元のマップが変わったら、次の要素へ進むときに
      // ConcurrentModificationException（本物の HashMap の繰り返しと同じ。最後の要素のあとは何も起きない。ADR-009）
      const src = sourceMap(coll);
      // LinkedList・Stack・ArrayDeque・PriorityQueue は、本物のイテレーターの進み方で回す（ADR-019）
      const qit = isQueueKind(coll) ? queueIterator(coll, rt.bctx) : null;
      const items = src ? [...coll] : qit ? [] : coll;
      const mod0 = src?.__t.modCount;
      for (let i = 0; qit ? qit.hasNext() : i < items.length; i++) {
        if (src && i > 0 && src.__t.modCount !== mod0) throw new JavaError('ConcurrentModificationException', null, node.right.loc);
        if (qit) {
          try { items[i] = qit.next(); } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = node.right.loc; throw e; }
        }
        const ienv = new JScope(env, 'block');
        const t = node.varType === 'var' ? (coll.__jelem ?? coll.__jlistElem ?? coll.__jsetElem ?? undefined) : node.varType;
        rt.recorder.record(binding, ienv, d, callDepth, () => {
          if (items[i] === null && isPrimitiveType(t) && !isArray(coll)) {
            // for (int x : list) の null の要素：本物は Iterator.next() の戻り値を intValue() で取り出す
            const boxed = coll.__jlistElem ?? coll.__jsetElem ?? boxType(t);
            throw npe(node.right.loc, `Cannot invoke "java.lang.${boxed}.${BOXES[boxed] ?? t}Value()" because the return value of "java.util.Iterator.next()" is null`);
          }
          declare(ienv, node.left.name, t, assignConvert(items[i], t));
          return ienv.bindings.get(node.left.name);
        });
        const c = loopControl(yield ev(node.body, ienv), node);
        if (c === 'break') break;
        if (c && c !== 'next') return c;
      }
      return undefined;
    }

    case 'SwitchStatement': {
      const r = yield runSwitch(node, env, rt, d, callDepth);
      // ラベルなしの break は switch を抜ける。ほかのラベルへの break は外へ渡す（ADR-027）
      return (r instanceof BreakSignal && (!r.label || hasLabel(node, r.label))) || r instanceof YieldSignal ? undefined : r;
    }
    case 'SwitchExpression': {
      // switch 式：当てはまった case の値（-> の右の式、または yield の値。ADR-008）
      const r = yield runSwitch(node, env, rt, d, callDepth);
      if (r instanceof YieldSignal) return r.value;
      throw compileError('switch 式が値を出さずに終わりました（yield が必要です）', node.loc, 'switch expression completes without providing a value');
    }
    case 'YieldStatement': return new YieldSignal(yield ev(node.argument));

    // ラベルつきのときだけ label を持たせる（ラベルなしの合図は今までと同じ物。ADR-027）
    case 'BreakStatement': return node.label ? Object.assign(new BreakSignal(), { label: node.label }) : new BreakSignal();
    case 'ContinueStatement': return node.label ? Object.assign(new ContinueSignal(), { label: node.label }) : new ContinueSignal();
    case 'ReturnStatement': return new ReturnSignal(node.argument ? yield ev(node.argument) : undefined);

    case 'ThrowStatement': {
      const exc = yield ev(node.argument);
      if (exc === null) throw npeAt(node.loc, 'Cannot throw exception', node.argument, env, rt);
      if (!isThrowable(exc)) throw compileError('throw できるのは例外のオブジェクトだけです', node.loc, 'incompatible types');
      throw new JThrow(exc, node.loc);
    }

    case 'TryStatement': {
      const rec = rt.recorder;
      const traceStart = rec.trace.length;
      const savedCurEnv = rec.curEnv;
      const savedStack = rec.callStack.length;
      let result;
      let pending = null;   // finally のあとで投げ直す例外
      try {
        // try (資源) は、本体のあとで資源を逆の順に close() する（ADR-020）
        let r;
        if (node.resources) r = yield withResources(node, 0, new JScope(env, 'block'), rt, d, callDepth);
        else r = yield ev(node.block);
        if (isSignal(r)) result = r;
      } catch (err) {
        // ホストの JS のスタックのあふれ（組み込みのメソッドから呼び戻した toString などの入れ子が深いとき）は、
        // Java の StackOverflowError として捕まえられる（ADR-002・ADR-013）
        const exc = toJavaException(err)
          ?? (err instanceof RangeError && /call stack|too much recursion/i.test(err.message) ? makeThrowable(BUILTIN_CLASSES.get('StackOverflowError'), null) : null);
        if (!exc) throw err;   // コンパイルエラー・上限超過は catch で捕まえない
        trimFailedTry(rec.trace, traceStart);
        rec.invalidate();   // 「前のイベント」が変わったので、次は全部のフレームを写す（ADR-014）
        rec.curEnv = savedCurEnv;
        while (rec.callStack.length > savedStack) rec.popFrame();
        pending = err;
        for (const h of node.handlers) {
          const types = h.types.map(t => rt.classes.get(t) ?? BUILTIN_CLASSES.get(t));
          if (types.some(t => !t)) throw compileError(`例外のクラス ${h.types.join(' | ')} が見つかりません`, h.loc, 'cannot find symbol');
          if (!types.some(t => isSubclassOf(exc.cls, t))) continue;
          pending = null;
          const cenv = new JScope(env, 'block');
          // 捕まえた時点（catch の行）を CatchBinding として記録する（「人」のステップが止まる。ADR-003）
          rec.record({ type: 'CatchBinding', loc: h.head.loc, end: h.head.end }, cenv, d, callDepth, () => {
            declare(cenv, h.param.name, h.types.join(' | '), exc);
            return exc;
          });
          try {
            const r = yield ev(h.body, cenv);
            if (isSignal(r)) result = r;
          } catch (err2) {
            pending = err2;
          }
          break;
        }
      }
      if (node.finalizer) {
        const rf = yield ev(node.finalizer);
        if (isSignal(rf)) return rf;   // finally の return・break は、例外や前の return より優先する
      }
      if (pending) throw pending;
      return result;
    }

    // ── 式 ────────────────────────────────────────────────────────────────────
    case 'Literal':
      switch (node.jtype) {
        case 'int': {
          const b = BigInt(node.value);
          // 10 進の int のリテラルは 2147483648 まで（-2147483648 のときだけ）。16 進などは 32 ビットの範囲で負の数になる
          if (node.decimal ? b > 2147483647n || b < -2147483648n : b > 0xffffffffn) {
            throw compileError(`整数 ${node.raw} は int の範囲を超えています（long にするなら末尾に L を付けます）`, node.loc, 'integer number too large');
          }
          return Number(BigInt.asIntN(32, b));
        }
        case 'long': return BigInt.asIntN(64, BigInt(node.value));
        case 'Class': return classLiteralValue(node.value, rt);
        case 'double': case 'float': return makeDouble(node.value);
        case 'char': return makeChar(node.value);
        case 'String': return rt.intern(node.value);
        case 'boolean': return node.value;
        case 'null': return null;
      }
      throw new Error(`unknown literal ${node.jtype}`);

    case 'Identifier': return lookupName(node.name, env, rt, node.loc);
    case 'ThisExpression': {
      const ctx = ctxOf(env);
      if (!ctx.thisObj) throw compileError('static メソッドの中では this は使えません', node.loc, 'non-static variable this cannot be referenced from a static context');
      if (node.qualifier) for (const at of enclosing(ctx, rt)) if (at.cls.name === node.qualifier) return at.obj;   // Main.this（ADR-028）
      return ctx.thisObj;
    }

    case 'BinaryExpression': {
      const a = yield ev(node.left);
      const b = yield ev(node.right);
      // 両側がラッパー型の == は参照の比較。値の箱は持たないので、Integer.valueOf のキャッシュの規則で決める（ADR-007）
      if (node.boxedCompare) return boxedSame(a, b, node.boxedCompare) === (node.operator === '==');
      const r = node.concat ? concat(a, b, rt) : binop(node.operator, a, b, node.loc, rt);
      // 定数式の文字列（"hel" + "lo"）は、コンパイル時に計算されてリテラルと同じく共有される（JLS 15.29）
      return isString(r) && isConstantExpression(node) ? rt.intern(r.s) : r;
    }
    case 'LogicalExpression': {
      const a = yield ev(node.left);
      if (node.operator === '&&') return a ? yield ev(node.right) : false;
      return a ? true : yield ev(node.right);
    }
    case 'UnaryExpression': return unop(node.operator, yield ev(node.argument), node.loc);
    case 'UpdateExpression': {
      const lv = yield lvalue(node.argument, env, rt, d, callDepth);
      const old = lv.get();
      const nv = assignConvert(binop(node.operator === '++' ? '+' : '-', old, 1, node.loc, rt), lv.type);
      lv.set(nv);
      return node.prefix ? nv : old;
    }
    case 'AssignmentExpression': {
      const lv = yield lvalue(node.left, env, rt, d, callDepth);
      let v;
      if (node.operator === '=') v = assignConvert(yield ev(node.right), lv.type);
      else {
        const old = lv.get(), right = yield ev(node.right);
        // 複合代入は暗黙のキャストを含む（int x; x += 1.5 は x = (int)(x + 1.5)）
        v = node.concat ? concat(old, right, rt) : coerce(binop(node.operator.slice(0, -1), old, right, node.loc, rt), lv.type);
      }
      lv.set(v);
      return v;
    }
    case 'ConditionalExpression': {
      const v = (yield ev(node.test)) ? yield ev(node.consequent) : yield ev(node.alternate);
      // 両側の型から決まる結果の型（静的な検査が付けた印）に変換する（true ? 1 : 2.0 は 1.0）
      return node.resultType ? coerce(v, node.resultType) : v;
    }
    case 'SequenceExpression': {
      let r;
      for (const e of node.expressions) r = yield ev(e);
      return r;
    }

    case 'MemberExpression': {
      if (node.computed) return (yield lvalue(node, env, rt, d, callDepth)).get();
      const name = node.property.name;
      if (node.object.type === 'Super') return (yield lvalue(node, env, rt, d, callDepth)).get();
      const obj = yield ev(node.object);
      if (obj === null) {
        const action = name === 'length' && node.objType?.endsWith('[]') ? 'Cannot read the array length' : `Cannot read field "${name}"`;
        throw npeAt(node.loc, action, node.object, env, rt);
      }
      if (isArray(obj)) {
        if (name === 'length') return obj.length;
        throw compileError(`配列に ${name} はありません（長さは length）`, node.loc, 'cannot find symbol');
      }
      if (isBuiltin(obj)) {
        if (!(name in obj.members)) throw noField(obj.name, name, node.loc);
        return obj.members[name];
      }
      if (isClass(obj)) return staticLvalue(findStaticField(obj, name) ?? (() => { throw compileError(`クラス ${obj.name} に static フィールド ${name} はありません`, node.loc, 'cannot find symbol'); })(), rt, node.loc).get();
      if (isJObject(obj)) return fieldLvalue(obj, name, node.loc, rt).get();
      throw compileError(`${typeName(obj)} にフィールド ${name} はありません`, node.loc, 'cannot find symbol');
    }

    case 'CallExpression': return yield evalCall(node, env, rt, d, callDepth);

    case 'LambdaExpression': return makeLambda(node, env, rt);
    case 'LambdaBody': return yield ev(node.body);
    case 'MethodReference': return yield makeMethodRef(node, env, rt, d, callDepth);

    case 'NewExpression': {
      if (node.anonymous) return yield instantiateAnonymous(node, packVarargs(node, yield* evAll(node.arguments)), env, rt, d, callDepth);
      if (node.initBlocks) {
        const { initBlocks, ...plain } = node;   // 物は、ふつうの new と同じに作る（ADR-036）
        return yield runInitBlocks(node, yield* _eval(plain, env, rt, depth, callDepth), env, rt, d, callDepth);
      }
      const name = node.callee.name;
      if ((name === 'ArrayList' || name === 'StringBuilder') && !rt.classes.has(name)) {
        const args = charsAsInts(yield* evAll(node.arguments));
        if (name === 'StringBuilder') return makeStringBuilder(args, rt.bctx);
        // new ArrayList<>()・new ArrayList<>(容量)・new ArrayList<>(別のリスト)。要素の型は静的な検査が付けた印（ADR-007）
        if (args[0] === null) throw new JavaError('NullPointerException', null, node.loc);
        return makeList(Array.isArray(args[0]) ? args[0] : [], { elemType: node.elemType ?? null });
      }
      // LinkedList・Stack・ArrayDeque・PriorityQueue。要素の型は静的な検査が付けた印（ADR-019）
      if (QUEUE_KINDS.has(name) && !rt.classes.has(name)) {
        const args = charsAsInts(yield* evAll(node.arguments));
        try {
          return constructQueue(name, args, node.elemType ?? null, rt.bctx);
        } catch (e) {
          if (e instanceof JavaError && !e.loc) e.loc = node.loc;
          throw e;
        }
      }
      // HashMap・TreeMap・LinkedHashMap・HashSet・TreeSet・LinkedHashSet。型引数は静的な検査が付けた印（ADR-009）
      if ((MAP_KINDS.has(name) || SET_KINDS.has(name)) && name !== 'Map' && name !== 'Set' && !rt.classes.has(name)) {
        const args = charsAsInts(yield* evAll(node.arguments));
        const ta = node.typeArgs ?? [];
        try {
          if (MAP_KINDS.has(name)) return constructMap(name, args, { keyType: ta[0] ?? null, valType: ta[1] ?? null }, rt.bctx);
          return constructSet(name, args, ta[0] ?? null, rt.bctx);
        } catch (e) {
          if (e instanceof JavaError && !e.loc) e.loc = node.loc;
          throw e;
        }
      }
      if (name === 'Scanner' && !rt.classes.has('Scanner')) {
        // new Scanner(System.in)：入力欄の内容を読む。new Scanner(文字列)：その文字列だけを、Scanner ごとの位置で読む（ADR-005・追記）
        const args = yield* evAll(node.arguments);
        if (isString(args[0])) return createScanner({ text: args[0].s.replace(/\r\n?/g, '\n'), pos: 0 });
        if (args[0] === null) throw new JavaError('NullPointerException', 'Cannot invoke "String.length()" because "s" is null', node.loc);   // 本物は StringReader の中で落ちる
        return createScanner(rt.input);
      }
      if (name === 'BigInteger' && !rt.classes.has('BigInteger')) {   // new BigInteger("123")・new BigInteger("ff", 16)（ADR-037）
        const args = yield* evAll(node.arguments);
        try {
          return parseBigInteger(args[0], args.length > 1 ? num(args[1]) : 10);
        } catch (e) {
          if (e instanceof JavaError && !e.loc) e.loc = node.loc;
          throw e;
        }
      }
      if ((name === 'SimpleEntry' || name === 'SimpleImmutableEntry') && !rt.classes.has(name)) {
        // new AbstractMap.SimpleEntry<>(k, v)・new AbstractMap.SimpleEntry<>(entry)（ADR-039）
        const args = yield* evAll(node.arguments);
        if (args.length === 1) {
          if (args[0] === null) throw new JavaError('NullPointerException', null, node.loc);
          return simpleEntry(name, args[0].key, args[0].value);
        }
        return simpleEntry(name, args[0], args[1]);
      }
      if (name === 'Random' && !rt.classes.has('Random')) {
        // new Random()・new Random(種)（ADR-022）
        const args = charsAsInts(yield* evAll(node.arguments));
        return createRandom(args.length ? args[0] : null);
      }
      if (name === 'String' && !rt.classes.has('String')) {
        // new String(…) は、中身が同じでも別のオブジェクト（== が false になる）
        const args = yield* evAll(node.arguments);
        // new String(char[])・new String(char[], 始まり, 個数) は、文字を並べた文字列（台帳 XR-082）
        if (isCharArray(args[0]) && (args.length === 1 || args.length === 3)) {
          try { return makeString(charsRange(args[0], args[1] ?? 0, args[2] ?? args[0].length)); } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = node.loc; throw e; }
        }
        if (args.length > 1) throw compileError('new String(…) に渡せるのは、なし・文字列・char の配列・char の配列と始まりと個数 です', node.loc, 'no suitable constructor found for String');
        return makeString(args.length ? stringOf(args[0], rt) : '');
      }
      const cls = rt.classes.get(name) ?? BUILTIN_CLASSES.get(name);
      if (!cls) throw compileError(`クラス ${name} が見つかりません`, node.callee.loc, 'cannot find symbol');
      const args = packVarargs(node, yield* evAll(node.arguments));
      // 総称クラスの型（Box<R>）は、今のフレームの型パラメータで置き換える（ADR-015）
      const tmap = node.objType ? ctxOf(env).tmap : null;
      return yield instantiate(cls, args, rt, d, callDepth, node.loc, node.signature, tmap ? substType(node.objType, tmap) : node.objType, ctxOf(env).closures);
    }

    case 'NewArrayExpression': {
      if (node.init) return yield ev(node.init);
      const sizes = (yield* evAll(node.dims)).map(x => coerce(x, 'int'));
      return newArray(node.elemType, sizes, 0);
    }
    case 'ArrayExpression':
      return makeArray(node.elemType, (yield* evAll(node.elements)).map(v => assignConvert(v, node.elemType)));

    case 'CastExpression': {
      const v = yield ev(node.argument);
      // 型パラメータへのキャスト（(T) x・(T[]) new Object[n]）は、消去した型で確かめる（本物と同じ。ADR-015）
      const t = node.erasedType ?? node.targetType;
      // (int) Object の値：中がその型のラッパー型でなければ ClassCastException（広げない。台帳 XR-069）
      if (node.unboxCast && v !== null && !instanceOf(v, node.unboxCast)) throw castError(v, `java.lang.${node.unboxCast}`, node.loc);
      if (isPrimitiveType(t)) return coerce(v, t);
      if (v !== null && !instanceOf(v, t, rt)) {
        throw new JavaError('ClassCastException', `class ${typeName(v)} cannot be cast to class ${t}`, node.loc);
      }
      return v;
    }
    case 'InstanceofExpression': {
      const v = yield ev(node.expression);
      const ok = instanceOf(v, node.targetType, rt);
      // o instanceof String s：当てはまれば s に入れる（今のブロックの変数にする。ADR-008）
      if (ok && node.binding) declare(env, node.binding.name, node.targetType, v);
      return ok;
    }
  }
  throw compileError(`${node.type} はまだ対応していません`, node.loc, `${node.type} is not supported yet`);
}

/** メソッドの呼び出し式 */
/** 可変長引数を並べて渡す呼び出し：静的な検査が付けた印（varargsPack）の位置から後ろを配列にまとめる（ADR-020） */
function packVarargs(node, vs) {
  const p = node.varargsPack;
  if (!p) return vs;
  return [...vs.slice(0, p.at), makeArray(p.elem, vs.slice(p.at).map(v => assignConvert(v, p.elem)))];
}

function* evalCall(node, env, rt, d, callDepth) {
  const evArgs = function* () {
    const vs = [];
    for (const a of node.arguments) vs.push(yield evaluate(a, env, rt, d, callDepth));
    return packVarargs(node, vs);
  };
  const callee = node.callee;
  const ctx = ctxOf(env);

  // super(…)・this(…)（コンストラクタの最初の文）
  if (node.constructorCall) {
    const args = yield* evArgs();
    if (callee.type === 'Super') {
      yield construct(ctx.cls.superClass, ctx.thisObj, args, rt, d, callDepth, node.loc);
      yield runInstanceInits(ctx, env, rt, d, callDepth);
    } else {
      yield callMethod(chooseMethod(ctx.cls.ctors, args, node.loc, ctx.cls.name), ctx.thisObj, args, rt, d, callDepth, node.loc);
    }
    return undefined;
  }

  // 呼び出し先（f・obj.m）を、引数より先に 1 つのイベントとして記録する（ADR-003 追記）。値は、ユーザーのメソッドなら
  // methodValue()（画面がユーザー定義の関数の呼び出しと見なす形）、組み込みのメソッドなら JS の関数。
  // JS・Python と同じく「呼び出しの最初の子が呼び出し先」になるので、置換のビューなどがそのまま使える
  const recordCallee = (fn) => rt.recorder.record(callee, env, d, callDepth, fn);

  // f(…)：同じクラス（と上のクラス）のメソッド
  if (callee.type === 'Identifier') {
    // 自分のクラスになければ、外側のクラスのメソッド（静的な検査が static のものだけを通す）
    let at = { cls: ctx.cls, obj: ctx.thisObj };
    if (!node.ownCall) for (const x of enclosing(ctx, rt)) if (findMethods(x.cls, callee.name).length) { at = x; break; }
    const self = at.obj;
    const cands = at.cls ? findMethods(at.cls, callee.name) : [];
    // extends Thread のクラスの中の getName()・sleep(…) など：Thread のメソッド（ADR-023）
    if (!cands.length && ctx.cls && isSubclassOf(ctx.cls, ThreadClass)) {
      recordCallee(() => nativeValue(rt, callee.name));
      const args = yield* evArgs();
      const recv = callee.name === 'sleep' || callee.name === 'currentThread' ? ThreadClass : ctx.thisObj;
      return yield invokeOn(recv, callee.name, args, node, env, rt, d, callDepth);
    }
    // synchronized のメソッドの中の wait()・notify()・notifyAll()：this の鍵（ADR-023 段階 2）
    // 匿名クラスの中の toString()・hashCode() など：囲むクラスのものではなく、自分が Object から継いだもの（ADR-028）
    if (!cands.length && ctx.thisObj && (MONITOR_METHODS.has(callee.name) || node.ownCall)) {
      recordCallee(() => nativeValue(rt, callee.name));
      const args = yield* evArgs();
      return yield invokeOn(ctx.thisObj, callee.name, args, node, env, rt, d, callDepth);
    }
    if (!cands.length) throw compileError(`メソッド ${callee.name} が見つかりません`, callee.loc, 'cannot find symbol');
    recordCallee(() => methodValue(rt, cands));
    const args = yield* evArgs();
    let m = chooseMethod(cands, args, node.loc, callee.name, node.signature);
    if (!m.static) {
      if (!self) throw compileError(`static メソッドの中から、インスタンスのメソッド ${m.name} は呼べません`, node.loc, `non-static method ${m.name}(${m.paramTypes.join(',')}) cannot be referenced from a static context`);
      // this がラムダ式（default メソッドの中で、抽象メソッドを呼ぶ）なら、ラムダ式の本体を呼ぶ（ADR-025）
      if (isLambda(self) && !m.body) return yield callFunctional(self, args, rt, d, callDepth, node.loc, m.name);
      m = dispatch(self, m);
    }
    return yield callMethod(m, m.static ? null : self, args, rt, d, callDepth, node.loc, callInfo(node, env));
  }

  const name = callee.property.name;
  // super.m(…)：上のクラスのメソッドを、オーバーライドを経由せずに呼ぶ
  if (callee.object.type === 'Super') {
    const sup = ctx.cls.superClass;
    const cands = findMethods(sup, name);
    recordCallee(() => (cands.length ? methodValue(rt, cands) : nativeValue(rt, name)));
    const args = yield* evArgs();
    if (!cands.length) return objectMethod(ctx.thisObj, name, args, rt, node.loc);
    return yield callMethod(chooseMethod(cands, args, node.loc, name, node.signature), ctx.thisObj, args, rt, d, callDepth, node.loc, callInfo(node, env));
  }

  // 受け手の式（obj）は、呼び出し先のイベントの中で評価する
  const tok = rt.recorder.enter(callee, env, d, callDepth);
  const obj = yield evaluate(callee.object, env, rt, d + 1, callDepth);
  rt.recorder.exit(tok, calleeValue(obj, name, rt));
  const args = yield* evArgs();
  return yield invokeOn(obj, name, args, node, env, rt, d, callDepth);
}

/**
 * obj.name(args) を、受け手の値の種類ごとに呼ぶ（evalCall と、メソッド参照 System.out::println などから。ADR-010）。
 * node は呼び出しの式（メソッド参照からは、位置と callee だけを持つノード）
 */
function* invokeOn(obj, name, args, node, env, rt, d, callDepth) {
  // 組み込みのメソッドがラムダ式を呼ぶときの、呼んだ所（ctx.call が使う。入れ子の呼び出しのために戻す）
  const saved = rt.callSite;
  rt.callSite = { env, depth: d + 1, callDepth, loc: node.loc };
  // 組み込みのメソッドが中身を書き換えうるなら、書き込みとして知らせる（ADR-014。読むだけのメソッドは除く）。
  // sort・removeIf などは、途中で呼ぶラムダ式（比べ方など）のイベントの後にも書き換えるので、終わった後にも知らせる
  const writes = mayWrite(obj, name);
  if (writes) noteHeapWrite();
  try {
    return yield invokeOnInner(obj, name, args, node, env, rt, d, callDepth);
  } finally {
    if (writes) noteHeapWrite();
    rt.callSite = saved;
  }
}

function* invokeOnInner(obj, name, args, node, env, rt, d, callDepth) {
  const callee = node.callee;
  if (name === 'getClass' && !args.length && obj !== null && !isClass(obj)) return classValue(obj, rt, node.loc);   // ADR-029
  if (obj?.javaClass && MONITOR_METHODS.has(name)) return yield* monitorMethod(obj, name, args, node.loc, rt);   // Main.class.wait()（ADR-030）
  if (isBuiltin(obj) && !(name in obj.members) && /^(equals|hashCode|toString)$/.test(name)) return objectMethod(obj, name, args, rt, node.loc);   // Class・Random などの物が Object から継いだもの
  if (isBuiltin(obj)) {
    const f = obj.members[name];
    if (typeof f !== 'function') throw noMethod(obj.name, name, callee.loc);
    try {
      return f(args, rt.bctx);
    } catch (e) {
      if (e instanceof JavaError && !e.loc) e.loc = node.loc;
      throw e;
    }
  }
  if (isClass(obj) && isSubclassOf(obj, ThreadClass) && !findMethods(obj, name).some(x => x.static)) {
    // Thread.sleep(ミリ秒)・Thread.currentThread()（ADR-023）
    if (name === 'sleep') { yield* rt.threads.sleep(Number(asLong(args[0])), node.loc); return VOID; }
    if (name === 'currentThread') return currentThreadObject(rt);
  }
  if (isClass(obj)) {
    ensureInit(obj, rt);
    // enum の values()・valueOf(String)（ADR-008）
    if (obj.kind === 'enum' && !findMethods(obj, name).some(x => x.static)) {
      if (name === 'values') return makeArray(obj.name, obj.constants);
      if (name === 'valueOf') {
        const c = isString(args[0]) && obj.constants.find(k => k.__enum.name === args[0].s);
        if (args[0] === null) throw new JavaError('NullPointerException', 'Name is null', node.loc);
        if (!c) throw new JavaError('IllegalArgumentException', `No enum constant ${obj.qualifiedName}.${args[0].s}`, node.loc);
        return c;
      }
    }
    const statics = findMethods(obj, name).filter(x => x.static);
    if (!statics.length && obj.builtin) throw noMethod(obj.name, name, callee.loc);   // Function.identity()（ADR-034）
    const m = chooseMethod(statics, args, node.loc, name, node.signature);
    return yield callMethod(m, null, args, rt, d, callDepth, node.loc, callInfo(node, env));
  }
  if (obj === null) {
    const sig = methodDescriptor(node, rt);
    throw npeAt(node.loc, sig ? `Cannot invoke "${sig}"` : `Cannot invoke "${name}()"`, callee.object, env, rt);
  }
  // wait・notify・notifyAll（Object の final のメソッド。どのオブジェクトでも、その鍵を持っているときだけ。ADR-023 段階 2）
  if (MONITOR_METHODS.has(name) && !isClass(obj) && (name === 'wait' ? args.length <= 1 : args.length === 0)) {
    return yield* monitorMethod(obj, name, args, node.loc, rt);
  }
  // ConcurrentHashMap の操作は同期として扱う（データ競合の候補にしない）。同期のないコレクション（ArrayList・HashMap など）の
  // 中身の読み書きは、データ競合の候補（読むだけのメソッドは読み、ほかは書き。ADR-023 段階 2）
  if (isMap(obj) && obj.kind === 'ConcurrentHashMap') rt.threads.synced(obj);
  else if (rt.threads.flowsOn && (isList(obj) || isMap(obj) || isSet(obj))) {
    const label = collectionLabel(callee.object, env, rt);
    if (label) rt.threads.access(obj, '(contents)', !READ_ONLY.has(name), node.loc, label);
  }
  if (isString(obj)) {
    let r;
    try {
      r = callStringMethod(obj, name, args, rt.bctx);
    } catch (e) {
      if (e instanceof JavaError && !e.loc) e.loc = node.loc;
      throw e;
    }
    if (r === undefined) throw noMethod('String', name, callee.loc);
    return r;
  }
  if (isStringBuilder(obj)) {
    let r;
    try { r = callStringBuilderMethod(obj, name, args, rt.bctx); } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = node.loc; throw e; }
    if (r !== undefined || /^(setCharAt|setLength)$/.test(name)) return r;
    return objectMethod(obj, name, args, rt, node.loc);
  }
  if (isJObject(obj)) {
    const cands = findMethods(obj.cls, name).filter(x => !x.static && x.body);
    if (cands.length) {
      const m = dispatch(obj, chooseMethod(cands, args, node.loc, name, node.signature));
      return yield callMethod(m, obj, args, rt, d, callDepth, node.loc, callInfo(node, env));
    }
    // Thread・AtomicInteger のメソッド（ADR-023）
    if (obj.__thread) { const r = yield* threadMethod(obj, name, args, node, rt, d, callDepth); if (r !== undefined) return r === VOID ? undefined : r; }
    if (obj.cls === AtomicIntegerClass) { const r = atomicMethod(obj, name, args, rt); if (r !== undefined) return r === VOID ? undefined : r; }
    // プール・Future・CountDownLatch・ReentrantLock（ADR-023 段階 2）
    if (CONCURRENT_CLASSES.has(obj.cls)) { const r = yield* concurrentMethod(obj, name, args, node, rt); if (r !== undefined) return r === VOID ? undefined : r; }
    // enum の定数のメソッド（ADR-008）
    if (isEnumConstant(obj) && obj.cls.builtin && Object.hasOwn(TIME, obj.cls.name)) {   // MONDAY.plus(1)・DAYS.between(a, b)（ADR-038）
      let r;
      try { r = callTimeMethod(obj, name, args); } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = node.loc; throw e; }
      if (r !== undefined) return r;
    }
    if (isEnumConstant(obj)) {
      switch (name) {
        case 'name': return rt.intern(obj.__enum.name);
        case 'ordinal': return obj.__enum.ordinal;
        case 'compareTo': return obj.__enum.ordinal - args[0].__enum.ordinal;
      }
    }
    if (name === 'compareTo' && isSubtypeName(obj.cls, 'Comparable')) return javaCompareTo(obj, args[0], rt);
    // Iterable の forEach・Iterator の remove（書いていなければ、本物の既定のメソッドと同じ。ADR-021）
    if (name === 'forEach' && args.length === 1 && isSubtypeName(obj.cls, 'Iterable')) {
      return iterableForEach(obj, args[0], node, env, rt, d, callDepth);
    }
    if (name === 'remove' && args.length === 0 && isSubtypeName(obj.cls, 'Iterator')) {
      throw new JavaError('UnsupportedOperationException', 'remove', node.loc);
    }
    if (functionMethodOf(obj.cls)) { const r = functionalDefault(obj, name, args, rt.bctx); if (r !== undefined) return r; }
    return objectMethod(obj, name, args, rt, node.loc);
  }
  // ラムダ式の値：抽象メソッド（apply・test・compare・自作のインターフェースのメソッドなど）は本体を呼ぶ。
  // reversed・negate などは新しい値を作る（ADR-010）
  if (isLambda(obj)) {
    if (name === 'forEach' && lambdaIface(obj) === 'Iterable') return iterableForEach(obj, args[0], node, env, rt, d, callDepth);
    // 自作のインターフェースの default メソッド（Box<String> b = () -> "x"; b.isEmpty()）は、
    // ラムダ式を this にしてインターフェースのメソッドの本体を呼ぶ（ADR-025）
    const iface = node.recvType && rt.classes.get(baseType(node.recvType));
    const defs = iface ? findMethods(iface, name).filter(x => !x.static && x.body) : [];
    if (defs.length) {
      const m = chooseMethod(defs, args, node.loc, name, node.signature);
      return yield callMethod(m, obj, args, rt, d, callDepth, node.loc, callInfo(node, env));
    }
    try {
      const r = functionalDefault(obj, name, args, rt.bctx);
      if (r !== undefined) { r.__fn.iface ??= lambdaIface(obj); return r; }   // negate・andThen などの結果は、もとと同じ型
    } catch (e) { if (e instanceof JavaError && !e.loc) e.loc = node.loc; throw e; }
    return yield callFunctional(obj, args, rt, d, callDepth, node.loc, name);
  }
  if (isArray(obj) && name === 'clone') return makeArray(obj.__jelem, obj);
  // リスト・StringBuilder・ラッパー型（Integer など）のメソッド（ADR-007）
  let r;
  try {
    if ((isList(obj) || isSet(obj)) && name === 'stream') r = streamOf(obj);   // ADR-011
    else if ((isList(obj) || isSet(obj)) && name === 'iterator') r = makeIterator(obj, rt.bctx);
    else if (isIterator(obj)) r = callIteratorMethod(obj, name, args, rt.bctx);
    else if (isStream(obj)) r = callStreamMethod(obj, name, args, rt.bctx);
    else if (isBigInteger(obj)) r = callBigIntegerMethod(obj, name, args);   // ADR-037
    else if (isTime(obj)) r = callTimeMethod(obj, name, args);   // ADR-038
    else if (isOptional(obj)) r = callOptionalMethod(obj, name, args, rt.bctx);
    else if (isQueueKind(obj)) r = callQueueMethod(obj, name, args, rt.bctx, node.argTypes);   // ADR-019
    else if (isList(obj)) r = callListMethod(obj, name, args, rt.bctx, node.argTypes);
    else if (isMap(obj)) r = callMapMethod(obj, name, args, rt.bctx, makeList);
    else if (isSet(obj)) r = callSetMethod(obj, name, args, rt.bctx);
    else if (isEntry(obj)) r = callEntryMethod(obj, name, args, rt.bctx);
    else if (isStringBuilder(obj)) r = callStringBuilderMethod(obj, name, args, rt.bctx);
    else if (isNumeric(obj) || isBool(obj)) r = callWrapperMethod(obj, name, args, rt.bctx);
  } catch (e) {
    if (e instanceof JavaError && !e.loc) e.loc = node.loc;
    throw e;
  }
  if (r === VOID) return undefined;
  if (r !== undefined || (isList(obj) && /^(add|clear|sort)$/.test(name)) || (isStringBuilder(obj) && /^(setCharAt|setLength)$/.test(name))) return r;
  throw compileError(`${typeName(obj)} の値に ${name}(…) はありません`, callee.loc, 'cannot find symbol');
}

/** 中身を書き換えない組み込みのクラス（static のメソッドだけ。値を作って返す） */
const PURE_CLASSES = new Set(['Class', 'Objects', 'Math', 'Integer', 'Long', 'Double', 'Character', 'String', 'List', 'Map', 'Set', 'Comparator',
  'Stream', 'IntStream', 'Optional', 'Collectors', 'BigInteger', ...Object.keys(TIME)]);
/** ArrayList・HashMap・StringBuilder などの、読むだけのメソッド */
const READ_ONLY = new Set(['getClass', 'get', 'size', 'isEmpty', 'contains', 'containsKey', 'containsValue', 'getOrDefault', 'indexOf',
  'peek', 'element', 'getFirst', 'getLast', 'peekFirst', 'peekLast', 'empty', 'search',
  'lastIndexOf', 'equals', 'hashCode', 'toString', 'length', 'charAt', 'stream', 'getKey', 'getValue', 'first', 'last',
  'firstKey', 'lastKey', 'keySet', 'values', 'entrySet', 'subList', 'substring', 'compareTo', 'iterator']);

/**
 * 組み込みのメソッドの呼び出しが、見えている物の中身を書き換えうるか（ADR-014）。迷うものは「書き換えうる」にする
 * （知らせ過ぎは遅くなるだけ、知らせ忘れは外側のフレームが古い値のまま表示される）。
 * 利用者のメソッド・ラムダ式の本体の中の書き込みは、そこで知らせるので、ここでは数えない
 */
function mayWrite(obj, name) {
  if (obj === null || typeof obj !== 'object') return false;   // 数・真偽値・char・null
  if (isString(obj)) return false;
  if (isBuiltin(obj)) return !PURE_CLASSES.has(obj.name);   // Arrays・Collections・System.out・Scanner など
  if (isList(obj) || isMap(obj) || isSet(obj) || isEntry(obj) || isStringBuilder(obj)) return !READ_ONLY.has(name);
  if (isIterator(obj)) return name === 'remove';   // remove() は元のコレクションを書き換える（hasNext・next は見えない進み具合だけ）
  return false;   // 自作のクラス・ラムダ式（本体の中で知らせる）・ストリーム・Optional・配列の clone
}

/**
 * ユーザーのメソッド（同じ名前のオーバーロードの組）を表す値。呼び出し先のイベントの値にする。
 * __type__: 'JSFunction' は、画面がユーザー定義の関数と見なす印（スナップショットでも複製されない）
 */
function methodValue(rt, cands) {
  const key = cands[0];
  if (!rt.methodValues.has(key)) {
    const v = { __type__: 'JSFunction', name: key.name, params: key.params.map(p => ({ type: 'Identifier', name: p })) };
    Object.defineProperty(v, 'javaMethods', { value: cands, enumerable: false });
    rt.methodValues.set(key, v);
  }
  return rt.methodValues.get(key);
}

/** 組み込みのメソッド（String・Object などのメソッド）を表す値（JS の関数。画面はネイティブの関数と見なす） */
function nativeValue(rt, name) {
  if (!rt.nativeValues.has(name)) {
    const f = function native() {};
    Object.defineProperty(f, 'name', { value: name });
    rt.nativeValues.set(name, f);
  }
  return rt.nativeValues.get(name);
}

/** obj.name(…) の呼び出し先の値 */
function calleeValue(obj, name, rt) {
  if (isLambda(obj)) return obj;   // f.apply(3) の呼び出し先は、ラムダ式の値（ƒ x -> x * 2）
  if (isBuiltin(obj)) return typeof obj.members[name] === 'function' ? obj.members[name] : nativeValue(rt, name);
  if (isClass(obj)) {
    const cands = findMethods(obj, name).filter(x => x.static);
    return cands.length ? methodValue(rt, cands) : nativeValue(rt, name);
  }
  if (isJObject(obj)) {
    const cands = findMethods(obj.cls, name).filter(x => !x.static);
    return cands.length ? methodValue(rt, cands) : nativeValue(rt, name);
  }
  return nativeValue(rt, name);
}

/** 組み込みの型の、java.util でないパッケージ（BUILTIN_CLASSES にないもの） */
/** 組み込みのクラスのコンストラクタの引数：char を渡せるのは int（容量・種）の所だけなので、文字コードの int にする（台帳 XR-082） */
const charsAsInts = (args) => args.map(a => (isChar(a) ? a.code : a));

const LANG_NAMES = /^(Integer|Long|Double|Character|Boolean|Short|Byte|Float|String|Object|Number|StringBuilder|Class|Math|System|Void)$/;
const STREAM_NAMES = /^(Stream|IntStream|DoubleStream|Collectors)$/;
/** 組み込みの型のうちインターフェース（println(List.class) は interface java.util.List） */
const INTERFACE_NAMES = /^(List|Map|Set|Collection|Queue|Deque|Entry|Stream|IntStream|DoubleStream|ExecutorService|Future)$/;
/** 型の名前（要素の型・自作のクラス）→ getClass().getName() の形 */
function binaryTypeName(t, rt) {
  const b = baseType(t), cls = rt.classes.get(b) ?? BUILTIN_CLASSES.get(b);
  if (cls) return cls.binaryName;
  if (b === 'Entry') return 'java.util.Map$Entry';
  if (b === 'SimpleEntry' || b === 'SimpleImmutableEntry') return `java.util.AbstractMap$${b}`;
  return `java.${LANG_NAMES.test(b) ? 'lang' : STREAM_NAMES.test(b) ? 'util.stream' : /^(ConcurrentHashMap|Executors)$/.test(b) ? 'util.concurrent' : 'util'}.${b}`;
}
/** 配列の型（要素の型 elem）のクラスの名前。[I・[[Ljava.lang.String; と、int[]・String[][] */
function arrayNames(elem0, rt) {
  const elem = elem0.replace(/<.*>/, ''), base = elem.replace(/(\[\])+$/, ''), dims = '['.repeat((elem.length - base.length) / 2 + 1);
  return { name: dims + (DESCRIPTORS[base] ?? `L${binaryTypeName(base, rt)};`), simple: `${rt.classes.get(base)?.anon ? '' : base}[]${elem.slice(base.length)}` };
}
/** 値のクラスの名前（getClass().getName()）と短い名前（getSimpleName()）。分からないものは null（ADR-029） */
function classNames(v, rt) {
  if (isArray(v)) return { ...arrayNames(v.__jelem, rt), type: `${v.__jelem}[]` };
  // List.of・keySet() など、本物では内部のクラスになる値は、名前を決められない（作り方・大きさで変わる）
  let name = null;
  if (v?.__anonName) name = v.__anonName;   // new ArrayList<>() {{ … }}（ADR-036）
  else if (v?.__jlist === 'Arrays.asList') name = 'java.util.Arrays$ArrayList';
  else if (isList(v)) name = /^(List|Collection)$/.test(v.__jlist) ? null : `java.util.${v.__jlist}`;
  else if (isSet(v)) name = v.__jset === 'Set' || v.__jview ? null : `java.util.${v.__jset}`;
  else if (isMap(v)) name = v.kind === 'Map' ? null : v.kind === 'ConcurrentHashMap' ? 'java.util.concurrent.ConcurrentHashMap' : `java.util.${v.kind}`;
  else if (isEntry(v) && v.__jentryKind) name = `java.util.AbstractMap$${v.__jentryKind}`;
  else if (isBigInteger(v)) name = 'java.math.BigInteger';
  else if (isTime(v)) name = `${TIME[v.kind].pkg}.${v.kind}`;
  else if (isOptional(v)) name = `java.util.${v.kind}`;
  else if (isJObject(v)) name = CONCURRENT_CLASSES.has(v.cls) && v.cls.name === 'ExecutorService' ? null : v.cls.binaryName;
  else if (isBuiltin(v)) name = v.name === 'Class' ? 'java.lang.Class' : /^(Scanner|Random)$/.test(v.name) ? `java.util.${v.name}` : null;
  else if (isString(v) || isNumeric(v) || isBool(v)) name = runtimeClassName(v);
  return name && { name, simple: v.cls?.anon || v.__anonName ? '' : v.cls?.local ? v.cls.name : name.replace(/^.*[.$]/, ''), type: isJObject(v) ? v.cls.name : /\$/.test(name) ? null : name.replace(/^.*\./, '') };
}
/** getClass() の値（Class）。同じクラスなら同じ物（== で比べられる。ADR-029） */
function classValue(v, rt, loc) {
  const names = classNames(v, rt);
  if (!names) throw compileError(`この値（${typeName(v)}）の getClass() はまだ対応していません`, loc, 'getClass() of this value is not supported yet');
  return classObject(names, rt);
}
/** クラスリテラル（Dog.class）の値。getClass() の値と同じ物（ADR-030） */
function classLiteralValue(t, rt) {
  const base = baseType(t);
  if (isArrayType(t)) return classObject({ ...arrayNames(elemTypeOf(t), rt), type: t }, rt);
  if (isPrimitiveType(t) || t === 'void') return classObject({ name: t, simple: t, type: t, word: '' }, rt);
  const cls = rt.classes.get(base) ?? BUILTIN_CLASSES.get(base);
  const iface = cls?.kind === 'interface' || (!rt.classes.has(base) && INTERFACE_NAMES.test(base));
  return classObject({ name: binaryTypeName(base, rt), simple: base, type: base, word: iface ? 'interface ' : 'class ' }, rt);
}
function classObject({ name, simple, type, word = 'class ' }, rt) {
  rt.classValues ??= new Map();
  if (!rt.classValues.has(name)) {
    const c = new JBuiltin('Class', {
      getName: () => rt.intern(name), getSimpleName: () => rt.intern(simple),
      isInstance: ([x]) => (type === null ? x !== null && classNames(x, rt)?.name === name : !isPrimitiveType(type) && type !== 'void' && instanceOf(x, type, rt)),
    });
    c.javaClass = name;
    c.toString = () => word + name;
    // synchronized (Main.class) は、static synchronized のメソッドと同じ鍵
    Object.defineProperty(c, 'lockKey', { value: rt.classes.get(type) ?? c, enumerable: false });
    rt.classValues.set(name, c);
  }
  return rt.classValues.get(name);
}

/** Object・Throwable から受け継ぐメソッド */
function objectMethod(obj, name, args, rt, loc) {
  switch (name) {
    case 'getClass': return classValue(obj, rt, loc);
    case 'toString': return makeString(stringOf(obj, rt, true));
    // record は成分で比べる（javaEquals・javaHashCode。ほかのクラスは同一性。ADR-020）
    case 'equals': return obj.cls?.record ? javaEquals(obj, args[0], rt) : obj === args[0];
    case 'hashCode': return obj.cls?.record ? javaHashCode(obj, rt) : identityHash(obj, rt);
    case 'getMessage': if (isThrowable(obj)) return obj.fields.message; break;
    case 'getCause': if (isThrowable(obj)) return obj.__cause ?? null; break;   // ExecutionException の元の例外（ADR-023 段階 2）
    case 'getSuppressed': if (isThrowable(obj)) return makeArray('Throwable', [...(obj.__suppressed ?? [])]); break;
    case 'addSuppressed':
      if (isThrowable(obj)) {
        if (args[0] === obj) throw new JavaError('IllegalArgumentException', 'Self-suppression not permitted', loc);
        if (args[0] === null) throw new JavaError('NullPointerException', 'Cannot suppress a null exception.', loc);
        addSuppressed(obj, args[0]);
        return undefined;
      }
      break;
  }
  // e.printStackTrace() など、継いでいる組み込みのクラスに Java ではあるもの（ADR-034）
  const owners = lookupOrder(obj.cls).filter(k => k.builtin).map(k => k.name);
  const known = missingInherited(obj.cls.kind === 'enum' ? ['Enum', ...owners] : owners, name);
  if (known) throw compileError(known[0], loc, known[1]);
  throw compileError(`クラス ${obj.cls.name} にメソッド ${name} はありません`, loc, 'cannot find symbol');
}
