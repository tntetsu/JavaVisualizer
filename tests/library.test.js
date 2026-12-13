/**
 * library.test.js — インタープリター単体の配布物（java-interpreter）を、そのものを import して確かめる（ADR-017）
 *
 * 画面を通さず、scripts/build-lib.mjs で作った配布物（共通コアと @lezer/java を中に含めた 1 つの ES モジュール）を、
 * Node とブラウザ（Playwright の Chromium）の両方で import して動かす。PyVisualizer の tests/library.test.js の写し。
 * - 約束した export の名前の一覧（黙って変えない。変えたら版を上げる）
 * - 配布物とソースで、題材の結果が同じ（まとめ方で壊れていない）
 * - 結果の形（status・output・error）・既定の言語は英語・ステップ実行・値の JSON の形・repr・traceToJSON（types を含む）
 * - CLI（java-interpreter-cli.mjs）
 * - ブラウザで import して Node と同じ結果になる。利用例（lib/example.html）が表を出す
 * - 使い方の説明（docs/library.md・library.en.md）：export がすべて載っている、Known Limitations の例が本当に扱えない、変更の記録に今の版がある
 * ブラウザのポートは 8174（ふさがっていれば次。ほかの画面のテストと並んで動く）。
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildLib, changelogHas, coreTag, libNames } from '../scripts/build-lib.mjs';
import { sortVersions } from '../scripts/lib-releases.mjs';
import { unreleasedNote } from '../scripts/lib/unreleased.mjs';
import * as source from '../src/lib/java-interpreter.js';
import { JavaDebugger } from '../src/engine/java-debugger.js';
import { VERSION } from '../src/lib/version.js';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/** 約束した export（docs/library.md の API の表と同じ） */
const API = ['BUILD', 'VERSION', 'createDebugger', 'repr', 'run', 'toJSON', 'traceToJSON', 'typeName'];

/** main の中身（と、ほかのメンバー）から 1 つのファイルのプログラムを作る */
const M = (body, members = '') => `public class Main {\n${members}    public static void main(String[] args) {\n${body}\n    }\n}\n`;

let dir;
let lib;
let files;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'javai-lib-'));
  files = await buildLib({ outDir: dir });
  lib = await import(pathToFileURL(files.lib).href);
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

/**
 * スレッドの題材（ADR-023 追記（ライブラリ））。本物の順が実行の速さで変わらない形（join で待つ・鍵で守る）にし、
 * 本物（OpenJDK 21）で何回か流して出力が同じことを確かめた。tests/cases/ にも同じものを置き、本物との比較（oracle・line-state）に入れている
 */
const THREADS = readFileSync(join(ROOT, 'tests/cases/threads_library_example.java'), 'utf8');
const THREADS_REAL = { output: ['6', 'done false'], stderr: ['Exception in thread "Thread-2" java.lang.IllegalStateException: boom'] };

/** humanStep で止まるイベントの位置の列（ライブラリの createDebugger と、画面の JavaDebugger を同じ物差しで比べる） */
const humanStops = (dbg) => {
  const out = [];
  for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) out.push(dbg.cursor);
  return out;
};

const samples = () => readdirSync(join(ROOT, 'samples')).filter(f => f.endsWith('.java')).sort().map(f => ({
  name: f, src: read(`samples/${f}`), stdin: existsSync(join(ROOT, 'samples', f.replace(/\.java$/, '.stdin'))) ? read(`samples/${f.replace(/\.java$/, '.stdin')}`) : '',
}));

// ── 配布物の形 ──

test('ADR-017：配布物の export は、約束した名前だけ（ソースの入口も同じ）', () => {
  assert.deepEqual(Object.keys(lib).sort(), API);
  assert.deepEqual(Object.keys(source).sort(), API);
});

test('ADR-017：配布物の名前と、BUILD に埋めた版・共通コアのタグ（CI と同じ）', () => {
  assert.deepEqual(libNames(), { lib: 'java-interpreter.js', cli: 'java-interpreter-cli.mjs' });
  assert.deepEqual(libNames('0.1.0'), { lib: 'java-interpreter-0.1.0.js', cli: 'java-interpreter-cli-0.1.0.mjs' });
  assert.equal(lib.VERSION, VERSION);
  assert.equal(lib.BUILD.version, VERSION);
  assert.equal(lib.BUILD.core, coreTag());
  assert.match(lib.BUILD.coreCommit, /^[0-9a-f]{40}$/);
  assert.equal(lib.BUILD.source, false);
  assert.equal(source.BUILD.source, true);
});

test('ADR-017：配布物は 1 つのファイルで、外のモジュールを import しない。先頭に、中に含めたパッケージのライセンスの表示', () => {
  const text = readFileSync(files.lib, 'utf8');
  assert.doesNotMatch(text, /^\s*import\s.*from\s+['"]/m);
  assert.doesNotMatch(text, /\bimport\(\s*['"]/);
  const head = text.slice(0, 2000);
  for (const name of ['@lezer/java', '@lezer/lr', '@lezer/common', 'js-interpreter']) assert.ok(head.includes(name), name);
  assert.match(head, /MIT License\. Copyright \(c\) 2026 Tetsuo Tanaka/);
  assert.match(head, /may change in 0\.x/);
});

test('ADR-017：配布物とソースで、全部の題材の結果（状態・出力・エラー・イベントの数）が同じ', () => {
  for (const p of samples()) {
    const a = lib.run(p.src, { stdin: p.stdin });
    const b = source.run(p.src, { stdin: p.stdin });
    assert.deepEqual(
      { status: a.status, output: a.output, error: a.error, events: a.trace.length },
      { status: b.status, output: b.output, error: b.error, events: b.trace.length }, p.name);
  }
});

// 振る舞いのテストは、配布物とソースの両方で流す（配布物が壊れていないこと。カバレッジは src/lib/ のソースで測る）
for (const [where, L] of [['配布物', () => lib], ['ソース', () => source]]) {
  // ── run の結果 ──

  test(`ADR-017 決定 2（${where}）：run は Java の誤りで投げず、状態と、型・文面・位置のそろったエラーを返す。既定の言語は英語`, () => {
    const cases = [
      [M('        System.out.println("a");\n        System.out.println(1 / 0);'), 'runtime-error', ['a'],
        { type: 'java.lang.ArithmeticException', message: '/ by zero', line: 4, column: 28 }, '整数を 0 で割りました。java.lang.ArithmeticException: / by zero'],
      [M('        int[] a = new int[1];\n        a[5] = 1;'), 'runtime-error', [],
        { type: 'java.lang.ArrayIndexOutOfBoundsException', message: 'Index 5 out of bounds for length 1', line: 4, column: 9 }, null],
      // 入れ子のクラスの名前は getClass().getName() と同じ Main$E
      [M('        throw new E("boom");', '    static class E extends RuntimeException { E(String m) { super(m); } }\n'), 'runtime-error', [],
        { type: 'Main$E', message: 'boom', line: 4, column: 9 }, null],
      // getMessage() が null なら null（JVM と同じ）
      [M('        throw new RuntimeException();'), 'runtime-error', [],
        { type: 'java.lang.RuntimeException', message: null, line: 3, column: 9 }, 'java.lang.RuntimeException'],
      // 構文エラー・コンパイルエラーは syntax-error。type で分ける。英語は javac の文面
      [M('        int x = 1'), 'syntax-error', [], { type: 'SyntaxError', message: "';' expected", line: 3, column: 1 }, '文の終わりに「;」がありません'],
      [M('        int x = 1.5;'), 'syntax-error', [],
        { type: 'CompileError', message: 'incompatible types: possible lossy conversion from double to int', line: 3, column: 17 },
        'double の値を int の変数に入れると、値が失われるおそれがあります（入れるなら (int) でキャストします）'],
      [M('        System.out.println(1);'), 'ok', ['1'], null, null],
    ];
    for (const [src, status, output, error, ja] of cases) {
      const r = L().run(src);
      assert.equal(r.status, status, src);
      assert.deepEqual(r.output, output, src);
      assert.deepEqual(r.error, error, src);
      assert.equal(r.source, src);
      if (status === 'syntax-error') assert.deepEqual(r.trace, [], src);
      if (ja !== null) assert.equal(L().run(src, { lang: 'ja' }).error.message, ja, src);
    }
  });

  test(`ADR-017 決定 2（${where}）：StackOverflowError は runtime-error で、英語の message は null（2,000 段。ADR-016）`, () => {
    const r = L().run(M('        f(0);', '    static void f(int n) {\n        f(n + 1);\n    }\n'));
    assert.equal(r.status, 'runtime-error');
    assert.equal(r.error.type, 'java.lang.StackOverflowError');
    assert.equal(r.error.message, null);
    assert.ok(r.trace.length > 2000);
  });

  test(`ADR-017 決定 2（${where}）：上限で止まったら step-limit（type は null）。止まるまでのトレースと出力を返す`, () => {
    const src = M('        int i = 0;\n        while (true) {\n            System.out.println(i);\n            i++;\n        }');
    const r = L().run(src, { maxSteps: 500 });
    assert.equal(r.status, 'step-limit');
    assert.ok(r.trace.length >= 490 && r.trace.length <= 520, String(r.trace.length));
    assert.ok(r.output.length > 5);
    assert.deepEqual(r.error, { type: null, message: 'Execution stopped: exceeded the maximum of 500 steps', line: null, column: null });
    assert.match(L().run(src, { maxSteps: 500, lang: 'ja' }).error.message, /最大ステップ数 500 を超えた/);
  });

  test(`ADR-017（${where}）：Scanner は stdin を読む（入力は出力に入らない）。consoleLogs の atIndex は出力したイベントの位置`, () => {
    const r = L().run(M('        java.util.Scanner sc = new java.util.Scanner(System.in);\n        String a = sc.nextLine();\n'
      + '        int b = sc.nextInt();\n        System.out.print(b + a);\n        System.out.println("!");'), { stdin: 'x\n3\n' });
    assert.deepEqual(r.output, ['3x!']);
    assert.equal(r.consoleLogs.length, 2);
    assert.equal(r.consoleLogs[0].eol, false);
    assert.equal(r.trace[r.consoleLogs[0].atIndex].nodeType, 'CallExpression');
  });

  test(`ADR-017（${where}）：使い方の誤り（source が文字列でない・lang が違う）だけは投げる`, () => {
    assert.throws(() => L().run(42), TypeError);
    assert.throws(() => L().run(M(''), { lang: 'fr' }), TypeError);
    assert.throws(() => L().createDebugger({}), TypeError);
  });

  // ── スレッド（ADR-023 追記（ライブラリ）） ──

  test(`ADR-023 追記（${where}）：スレッドの題材は本物と同じ出力・標準エラー。races・flows を書き、humanStep は画面（JavaDebugger）と同じ所で止まる`, () => {
    const r = L().run(THREADS);
    assert.equal(r.status, 'ok', JSON.stringify(r.error));
    assert.deepEqual({ output: r.output, stderr: r.stderr }, THREADS_REAL);
    assert.deepEqual(r.races.map(x => [x.variable, x.flow, x.prev.flow]), [['Main.unsafe', 3, 2]]);
    const t = L().traceToJSON(r.trace);
    assert.deepEqual([...new Set(t.flatMap(ev => (ev.flows ?? []).map(f => f.name)))], ['main', 'Thread-0', 'Thread-1', 'Thread-2']);
    // 画面と同じ所で止まる（スレッドの題材とサンプル 36〜38）
    for (const [name, src] of [['threads_library_example', THREADS], ...samples().filter(p => /^3[678]_/.test(p.name)).map(p => [p.name, p.src])]) {
      const res = L().run(src);
      assert.deepEqual(humanStops(L().createDebugger(res)), humanStops(new JavaDebugger(src)), name);
    }
  });

  test(`ADR-023 追記（${where}）：デッドロックと shutdown() を忘れたプールは runtime-error（Deadlock・PoolNotShutdown）。止まるまでのトレースでステップ実行できる`, () => {
    const dead = L().run(M('        Thread t = new Thread(() -> { synchronized (B) { sleep(); synchronized (A) { } } });\n'
      + '        t.start();\n        synchronized (A) { sleep(); synchronized (B) { } }',
    '    static final Object A = new Object();\n    static final Object B = new Object();\n'
      + '    static void sleep() { try { Thread.sleep(10); } catch (InterruptedException e) { } }\n'));
    assert.equal(dead.status, 'runtime-error');
    assert.equal(dead.error.type, 'Deadlock');
    assert.ok(L().createDebugger(dead).trace.length > 10);
    const pool = L().run(`import java.util.concurrent.*;\n${M('        ExecutorService ex = Executors.newSingleThreadExecutor();\n        ex.execute(() -> System.out.println("job"));')}`);
    assert.deepEqual([pool.status, pool.output, pool.error.type, pool.error.line], ['runtime-error', ['job'], 'PoolNotShutdown', 4]);
  });

  // ── ステップ実行 ──

  test(`ADR-017（${where}）：createDebugger の humanStep は、画面と同じ所で止まる（for の各回で止まる）`, () => {
    const dbg = L().createDebugger(L().run(M('        int total = 0;\n        for (int i = 0; i < 3; i++) {\n            total += i;\n        }')));
    const lines = [];
    const is = [];
    for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
      lines.push(dbg.getCurrentEvent().loc.line);
      const v = dbg.getVariables('all');
      if ('i' in v) is.push(v.i);
    }
    assert.deepEqual(lines, [3, 4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4]);
    assert.deepEqual([...new Set(is)], [0, 1, 2, 3]);
    dbg.humanStepBack();
    assert.equal(dbg.getCurrentEvent().loc.line, 4);
  });

  test(`ADR-017（${where}）：エラーで止まったトレースでもステップ実行できる（出力・コールスタック・戻る）`, () => {
    const r = L().run(M('        f(2);\n        f(0);', '    static int f(int n) {\n        System.out.println(n);\n        return 10 / n;\n    }\n'));
    assert.equal(r.status, 'runtime-error');
    const dbg = L().createDebugger(r);
    assert.equal(dbg.trace, r.trace);
    dbg.continue([{ line: 4 }]);
    assert.equal(dbg.getCurrentEvent().loc.line, 4);
    assert.deepEqual(dbg.getCallStack().map(f => f.name), ['main', 'f']);
    assert.deepEqual(dbg.getConsoleOutput().map(l => l.text), ['2']);
    while (!dbg.isDone()) dbg.stepIn();
    assert.equal(dbg.cursor, r.trace.length);
    dbg.stepBack();
    assert.equal(dbg.cursor, r.trace.length - 1);
    for (const m of ['stepIn', 'stepOver', 'stepOut', 'stepBack', 'humanStep', 'humanStepBack', 'continue', 'getCurrentEvent', 'getVariables', 'getCallStack', 'getConsoleOutput', 'isDone']) {
      assert.equal(typeof dbg[m], 'function', m);
    }
  });

  // ── 値 ──

  /** main の最後のイベントの、main の変数（と run の結果） */
  const localsOf = (src) => {
    const r = L().run(src);
    assert.equal(r.status, 'ok', JSON.stringify(r.error));
    return { r, v: r.trace.findLast(ev => ev.callStack.length === 1).env[0] };
  };

  const VALUES = M([
    '        int n = 3;', '        long big = 9223372036854775807L;', '        double d = 0.5;', '        double inf = 1.0 / 0;', '        double nan = 0.0 / 0;',
    '        char c = \'a\';', '        boolean b = true;', '        String s = "hi";', '        Integer box = 1000;',
    '        int[] arr = {1, 2};', '        int[][] grid = new int[2][1];', '        ArrayList<Integer> xs = new ArrayList<>();', '        xs.add(1);',
    '        List<String> lo = List.of("a");', '        HashMap<String, Integer> m = new HashMap<>();', '        m.put("a", 1);',
    '        TreeSet<Integer> ts = new TreeSet<>();', '        ts.add(2);', '        StringBuilder sb = new StringBuilder("ab");',
    '        Optional<String> op = Optional.of("x");', '        Optional<String> empty = Optional.empty();', '        Color col = Color.GREEN;',
    '        Node nd = new Node(1);', '        RuntimeException ex = new RuntimeException("bad");', '        Comparator<Integer> cmp = (p, q) -> p - q;',
    '        Map.Entry<String, Integer> en = null;', '        for (Map.Entry<String, Integer> e : m.entrySet()) {', '            en = e;', '        }',
    '        Object nul = null;', '        int done = 0;',
  ].join('\n'), '    enum Color { RED, GREEN }\n    static class Node {\n        int val;\n        Node next;\n        Node(int v) { val = v; }\n    }\n')
    .replace('public class Main', 'import java.util.*;\n\npublic class Main');

  test(`ADR-017 決定 4（${where}）：toJSON は、決まった JSON の形にする（docs/library.md の表）`, () => {
    const { v } = localsOf(VALUES);
    const j = (k) => L().toJSON(v[k]);
    assert.equal(j('n'), 3);
    assert.deepEqual(j('big'), { type: 'long', value: '9223372036854775807' });
    assert.deepEqual(j('d'), { type: 'double', value: 0.5 });
    assert.deepEqual(j('inf'), { type: 'double', value: 'Infinity' });
    assert.deepEqual(j('nan'), { type: 'double', value: 'NaN' });
    assert.deepEqual(j('c'), { type: 'char', value: 'a' });
    assert.equal(j('b'), true);
    assert.deepEqual(j('s'), { type: 'String', value: 'hi' });
    assert.equal(j('box'), 1000, '包みの型は中のプリミティブと同じ形');
    assert.deepEqual(j('arr'), { type: 'array', elemType: 'int', items: [1, 2] });
    assert.deepEqual(j('grid'), { type: 'array', elemType: 'int[]', items: [{ type: 'array', elemType: 'int', items: [0] }, { type: 'array', elemType: 'int', items: [0] }] });
    assert.deepEqual(j('xs'), { type: 'list', class: 'ArrayList', items: [1] });
    assert.deepEqual(j('lo'), { type: 'list', class: 'List', items: [{ type: 'String', value: 'a' }] });
    assert.deepEqual(j('m'), { type: 'map', class: 'HashMap', entries: [[{ type: 'String', value: 'a' }, 1]] });
    assert.deepEqual(j('ts'), { type: 'set', class: 'TreeSet', items: [2] });
    assert.deepEqual(j('sb'), { type: 'StringBuilder', value: 'ab' });
    assert.deepEqual(j('op'), { type: 'Optional', value: { type: 'String', value: 'x' } });
    assert.deepEqual(j('empty'), { type: 'Optional' });
    assert.deepEqual(j('col'), { type: 'enum', class: 'Main$Color', name: 'GREEN' });
    assert.deepEqual(j('nd'), { type: 'object', class: 'Main$Node', attrs: { val: 1, next: null } });
    assert.deepEqual(j('ex'), { type: 'exception', class: 'java.lang.RuntimeException', message: 'bad', attrs: {} });
    assert.deepEqual(j('cmp'), { type: 'lambda', name: '(p, q) -> p - q' });
    assert.deepEqual(j('en'), { type: 'entry', key: { type: 'String', value: 'a' }, value: 1 });
    assert.equal(j('nul'), null);
    // JSON にできる（値の中に JS の物が残らない）
    for (const k of Object.keys(v)) assert.doesNotThrow(() => JSON.stringify(j(k)), k);
  });

  test(`ADR-017 決定 4（${where}）：toJSON は、同じ物（String を含む）を 2 か所から指す所・循環を id と ref で書く`, () => {
    const { v } = localsOf(M([
      '        int[] b = {7};', '        int[][] c = {b, b};', '        Node a = new Node();', '        a.next = a;',
      '        String s = "hi";', '        String t = new String("hi");', '        String[] same = {s, s, t};',
    ].join('\n'), '    static class Node {\n        Node next;\n    }\n'));
    assert.deepEqual(L().toJSON(v.c), { type: 'array', elemType: 'int[]', items: [{ type: 'array', id: 1, elemType: 'int', items: [7] }, { type: 'ref', id: 1 }] });
    assert.deepEqual(L().toJSON(v.a), { type: 'object', id: 1, class: 'Main$Node', attrs: { next: { type: 'ref', id: 1 } } });
    // == で同じ String は ref、equals だけ同じ String（new String）は別のもの
    assert.deepEqual(L().toJSON(v.same).items, [{ type: 'String', id: 1, value: 'hi' }, { type: 'ref', id: 1 }, { type: 'String', value: 'hi' }]);
  });

  test(`ADR-017 決定 5（${where}）：repr は println と同じ文字列。result を渡すと利用者の toString() を呼び、トレース・出力は変わらない。ハッシュの数はいつも ?`, () => {
    const { r, v } = localsOf(M([
      '        P p = new P(1);', '        Loop lp = new Loop();', '        Bad bd = new Bad();', '        Plain pl = new Plain();',
      '        int[] arr = {1};', '        java.util.ArrayList<P> ps = new java.util.ArrayList<>();', '        ps.add(p);', '        System.out.println(pl);',
    ].join('\n'), [
      '    static int calls = 0;',
      '    static class P {', '        int x;', '        P(int x) { this.x = x; }',
      '        public String toString() { Main.calls++; System.out.println("side"); return "P(" + x + ")"; }', '    }',
      '    static class Loop {', '        public String toString() { while (true) { } }', '    }',
      '    static class Bad {', '        public String toString() { throw new IllegalStateException("no"); }', '    }',
      '    static class Plain { }', '',
    ].join('\n')));
    const n = r.trace.length;
    const logs = r.consoleLogs.length;
    assert.match(r.output[0], /^Main\$Plain@[0-9a-f]+$/, '実行中の println はハッシュの数を出す');
    assert.equal(L().repr(v.p, r), 'P(1)');
    assert.equal(L().repr(v.p), 'Main$P@?', 'result がなければ利用者のコードを呼ばない');
    assert.equal(L().repr(v.ps, r), '[P(1)]');
    assert.equal(L().repr(v.ps), '[Main$P@?]');
    assert.equal(L().repr(v.lp, r), 'Main$Loop@?', '終わらない toString は、呼ばない表示');
    assert.equal(L().repr(v.bd, r), 'Main$Bad@?', '例外を投げる toString は、呼ばない表示');
    assert.equal(L().repr(v.pl, r), 'Main$Plain@?');
    assert.equal(L().repr(v.arr, r), '[I@?');
    assert.equal(L().repr(v.args), '[Ljava.lang.String;@?');
    assert.equal(r.trace.length, n);
    assert.equal(r.consoleLogs.length, logs);
    assert.equal(r.trace.findLast(ev => ev.env.at(-1)['Main.calls'] !== undefined).env.at(-1)['Main.calls'], 0, 'トレースの static フィールドは変わらない');
    assert.equal(L().typeName(v.p), 'P');
    assert.equal(L().typeName(v.ps), 'ArrayList<P>');
    assert.equal(L().typeName(v.arr), 'int[]');
  });

  test(`ADR-017 決定 5（${where}）：repr・typeName（数・文字・入れ物・包みの型）`, () => {
    const { r, v } = localsOf(VALUES);
    const cases = { n: ['3', 'int'], big: ['9223372036854775807', 'long'], d: ['0.5', 'double'], inf: ['Infinity', 'double'], c: ['a', 'char'],
      s: ['hi', 'String'], box: ['1000', 'int'], lo: ['[a]', 'List'], m: ['{a=1}', 'HashMap<String,Integer>'], sb: ['ab', 'StringBuilder'],
      op: ['Optional[x]', 'Optional'], col: ['GREEN', 'Color'], ex: ['java.lang.RuntimeException: bad', 'RuntimeException'], en: ['a=1', 'Entry'],
      nul: ['null', 'null'], cmp: ['Main$$Lambda@?', 'lambda'], nd: ['Main$Node@?', 'Node'] };
    for (const [k, [s, t]] of Object.entries(cases)) {
      assert.equal(L().repr(v[k], r), s, k);
      assert.equal(L().repr(v[k]), s, `${k}（result なし）`);
      assert.equal(L().typeName(v[k]), t, k);
    }
  });

  test(`ADR-017 決定 6（${where}）：traceToJSON は約束した欄だけを書き、JSON にできる（全部の題材）。types は env の名前の宣言の型。env: false で変数と型を省く`, () => {
    const keys = ['phase', 'nodeType', 'loc', 'end', 'depth', 'callDepth', 'callStack', 'matchIdx', 'env', 'types', 'flow', 'flows', 'races'];
    for (const p of samples()) {
      const r = L().run(p.src, { stdin: p.stdin });
      const t = JSON.parse(JSON.stringify(L().traceToJSON(r.trace)));
      assert.equal(t.length, r.trace.length, p.name);
      for (const ev of t) {
        for (const k of Object.keys(ev)) assert.ok([...keys, 'value'].includes(k), `${p.name}: ${k}`);
        if ('value' in ev) assert.equal(ev.phase, 'exit', p.name);
        const names = new Set(ev.env.flatMap(s => Object.keys(s)));
        for (const k of Object.keys(ev.types)) assert.ok(names.has(k), `${p.name}: env にない ${k} の型`);
      }
    }
    const src = M('        int n = 1;\n        double z = f(n);', '    static int c = 1;\n    static int f(int a) {\n        Integer b = a;\n        return b;\n    }\n');
    const t = L().traceToJSON(L().run(src).trace);
    const first = t.find(ev => ev.callStack.length === 1 && ev.nodeType === 'VariableDeclaration');
    assert.deepEqual(first.types, { args: 'String[]', 'Main.c': 'int' }, 'まだ宣言していない n・z の型は書かない');
    const inF = t.findLast(ev => ev.callStack.at(-1)?.name === 'f');
    assert.deepEqual(inF.types, { a: 'int', b: 'Integer', 'Main.c': 'int' });
    assert.deepEqual(inF.callStack[1], { name: 'f', loc: { line: 9, column: 20 }, callId: 2, args: [1] });
    assert.deepEqual(t.findLast(ev => ev.callStack.length === 1).types, { args: 'String[]', n: 'int', z: 'double', 'Main.c': 'int' });
    const noEnv = L().traceToJSON(L().run(src).trace, { env: false });
    assert.ok(noEnv.every(ev => !('env' in ev) && !('types' in ev)));
  });
}

// ── CLI ──

test('ADR-017：CLI（java-interpreter-cli.mjs）は出力・エラー・トレースの JSON を出す。終了コードは 0・1・2', () => {
  const prog = join(dir, 'Main.java');
  writeFileSync(prog, M('        java.util.Scanner sc = new java.util.Scanner(System.in);\n        String name = sc.nextLine();\n'
    + '        System.out.println("hi " + name);\n        System.out.println(1 / 0);'));
  writeFileSync(join(dir, 'Main.stdin'), 'Ann\n');
  const runCli = (...args) => spawnSync(process.execPath, [files.cli, ...args], { encoding: 'utf8' });
  const r = runCli(prog, '--trace', join(dir, 'out.json'));
  assert.equal(r.status, 1);
  assert.equal(r.stdout, 'hi Ann\n');
  assert.match(r.stderr, /^Exception in thread "main" java\.lang\.ArithmeticException: \/ by zero \(line 6\)\n\[trace \d+\]\n$/);
  const out = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8'));
  assert.equal(out.version, VERSION);
  assert.equal(out.status, 'runtime-error');
  assert.ok(out.trace.length > 10 && 'env' in out.trace[0] && 'types' in out.trace[0]);
  assert.match(runCli(prog, '--lang', 'ja').stderr, /^実行時エラー（6行目）: 整数を 0 で割りました。/);
  writeFileSync(join(dir, 'other.stdin'), 'Bob\n');
  assert.equal(runCli(prog, '--stdin', join(dir, 'other.stdin')).stdout, 'hi Bob\n');
  writeFileSync(prog, M('        int x = 1'));
  assert.match(runCli(prog).stderr, /^Main\.java:3: error: ';' expected\n/);
  assert.match(runCli(prog, '--lang', 'ja').stderr, /^構文エラー（3行目）: /);
  writeFileSync(prog, M('        System.out.println(1);'));
  const ok = runCli(prog, '--no-env', '--trace', join(dir, 'out.json'));
  assert.equal(ok.status, 0);
  assert.ok(!('env' in JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')).trace[0]));
  assert.equal(runCli('--version').stdout.trim(), VERSION);
  assert.equal(runCli().status, 2);
  assert.equal(runCli(prog, '--lang', 'fr').status, 2);
  assert.equal(runCli(join(dir, 'None.java')).status, 2);
  assert.equal(runCli(prog, '--stdin', join(dir, 'none.stdin')).status, 2);
  // スレッド（ADR-023 追記（ライブラリ））：ほかのスレッドの例外の 1 行は標準エラー。--no-flows で flows を省く。デッドロックは種類と行
  writeFileSync(prog, THREADS);
  const th = runCli(prog, '--trace', join(dir, 'out.json'));
  assert.equal(th.status, 0);
  assert.equal(th.stdout, '6\ndone false\n');
  assert.match(th.stderr, /^Exception in thread "Thread-2" java\.lang\.IllegalStateException: boom\n\[trace \d+\]\n$/);
  const thJson = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8'));
  assert.deepEqual([thJson.stderr, thJson.races.length], [THREADS_REAL.stderr, 1]);
  assert.ok(thJson.trace.some(ev => ev.flows));
  runCli(prog, '--no-flows', '--trace', join(dir, 'out.json'));
  assert.ok(JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')).trace.every(ev => !('flows' in ev)));
  writeFileSync(prog, `import java.util.concurrent.*;\n${M('        ExecutorService ex = Executors.newFixedThreadPool(1);\n        ex.execute(() -> { });')}`);
  assert.match(runCli(prog).stderr, /^PoolNotShutdown: the program does not terminate: pool-1 was not shut down \(line 4\)\n/);
  writeFileSync(prog, M('        System.out.println(1);'));
  // リポジトリの中の scripts/run.mjs も同じ（CLI の元）
  assert.equal(spawnSync(process.execPath, [join(ROOT, 'scripts/run.mjs'), prog], { encoding: 'utf8' }).stdout, '1\n');
});

// ── 版・Release ──

test('ADR-017（0.1.1）：全部の題材のトレースに、表にない値（unknown）と JS の関数のソースが出ない。メソッドは名前だけ、break などの文は値を書かない', () => {
  const kinds = new Set();
  for (const f of readdirSync(join(ROOT, 'samples')).filter(x => x.endsWith('.java'))) {
    const r = source.run(read(`samples/${f}`), { stdin: '3\n4\nabc\n' });
    const walk = (v) => {
      if (v === null || typeof v !== 'object') return;
      assert.ok(v.type !== 'unknown' && v.type !== 'function', `${f}: ${JSON.stringify(v).slice(0, 120)}`);
      if (v.type === 'method' || v.type === 'builtin') kinds.add(`${v.type}:${v.name}`);
      Object.values(v).forEach(walk);
    };
    for (const ev of r.trace) {
      const e = source.traceToJSON([ev], { env: false })[0];
      if (/^(Break|Continue|Yield|Return)Statement$/.test(e.nodeType) && e.phase === 'exit') assert.ok(!('value' in e) || e.nodeType === 'ReturnStatement', `${f}: ${e.nodeType}`);
      walk(e);
    }
  }
  for (const k of ['method:fib', 'method:println', 'builtin:Scanner']) assert.ok(kinds.has(k), k);
});

test('ADR-017：Release の前に、説明の「変更の記録」（どの深さの見出しでもよい）にその版の行があるかを確かめる', () => {
  const doc = (h) => `# t\n\n## 版と変更の記録\n\n${h} 変更の記録\n\n| 版 | 日付 | 内容 |\n|---|---|---|\n| 0.1.0 | 2026-12-11 | 最初 |\n\n## 作る人へ\n\n| 0.2.0 | x | 別の表 |\n`;
  assert.equal(changelogHas(doc('###'), '0.1.0'), true);
  assert.equal(changelogHas(doc('##'), '0.1.0'), true);
  assert.equal(changelogHas(doc('###'), '0.2.0'), false, '変更の記録の外の表の行を数えた');
  assert.equal(changelogHas(doc('###'), '0.1'), false);
  assert.equal(changelogHas('# t\n\n| 0.1.0 | x | y |\n', '0.1.0'), false, '変更の記録の見出しがない');
  assert.equal(changelogHas(read('docs/library.md'), VERSION), true, 'docs/library.md');
  assert.equal(changelogHas(read('docs/library.en.md').replace('### Change log', '### 変更の記録'), VERSION), true);
});

test('ADR-017：版を新しい順に並べる。Release に出していない変更の知らせ（doctor）', () => {
  assert.deepEqual(sortVersions(['0.1.0', '0.10.0', '0.2.1', '0.2.0', '1.0.0']), ['1.0.0', '0.10.0', '0.2.1', '0.2.0', '0.1.0']);
  const fakeGit = ({ tags = '', changed = '', coreThen = 'a', coreNow = 'a' }) => (args) => {
    if (args[0] === 'tag') return tags;
    if (args[0] === 'diff') return changed;
    if (args[0] === 'show') return `INTERP_CORE_REF: ${args[1].startsWith('HEAD') ? coreNow : coreThen}`;
    return null;
  };
  assert.match(unreleasedNote(fakeGit({})), /まだ Release を出していない/);
  assert.match(unreleasedNote(fakeGit({ tags: 'java-interpreter-v0.1.0' })), /java-interpreter-v0\.1\.0 の後、配布物の中身は変わっていない/);
  assert.match(unreleasedNote(fakeGit({ tags: 'java-interpreter-v0.2.0\njava-interpreter-v0.1.0', changed: 'src/engine/parse.js\nsrc/lib/to-json.js' })), /v0\.2\.0 の後に、Release に出していない変更がある（2 個のファイル）/);
  assert.match(unreleasedNote(fakeGit({ tags: 'java-interpreter-v0.1.0', coreNow: 'b' })), /（共通コアのタグ）/);
});

// ── 文書 ──

test('ADR-017：docs/library.md・library.en.md に、約束した export がすべて載り、Known Limitations の例は本当に扱えない', () => {
  const codesOf = (text) => {
    const sec = text.split(/\n## /).find(s => /^(Known Limitations|扱えないもの)/.test(s));
    assert.ok(sec, 'Known Limitations の節がない');
    return [...sec.matchAll(/^\|[^|\n]*\|\s*`([^`]+)`\s*\|/gm)].map(m => m[1].replace(/\\n/g, '\n'));
  };
  const ja = read('docs/library.md');
  const en = read('docs/library.en.md');
  for (const name of API) {
    assert.ok(ja.includes(`\`${name}`), `library.md に ${name} がない`);
    assert.ok(en.includes(`\`${name}`), `library.en.md に ${name} がない`);
  }
  const codes = codesOf(ja);
  assert.ok(codes.length >= 8, `例が少ない（${codes.length}）`);
  assert.deepEqual(codesOf(en), codes, '日英で Known Limitations の例の並びが違う');
  for (const code of codes) {
    // 例は main の中身（「class 」で始まるものはクラスの宣言として main の外に置く）
    const src = /^(class |interface |record |static |import )/.test(code) ? `${code.startsWith('import ') ? code + '\n' : ''}public class Main {\n${code.startsWith('import ') ? '' : code + '\n'}    public static void main(String[] args) { }\n}\n` : M(code);
    const r = lib.run(src);
    assert.equal(r.status, 'syntax-error', `扱えないと書いたのに動く：${code}（${r.status}）`);
  }
  for (const text of [ja, en]) assert.match(text, new RegExp(`\\| ${VERSION.replace(/\./g, '\\.')} \\|`), '変更の記録に今の版がない');
});

// ── ブラウザ ──

test('ADR-017：ブラウザで配布物を import して、Node と同じ結果になる。利用例（lib/example.html）が表を出す', async () => {
  const { chromium } = await import('playwright');
  const { serveFree } = await import('../scripts/lib/serve-free.mjs');
  copyFileSync(join(ROOT, 'lib/example.html'), join(dir, 'example.html'));
  writeFileSync(join(dir, 'blank.html'), '<!DOCTYPE html><title>blank</title>');
  const srv = await serveFree({ servedir: dir, host: '127.0.0.1', port: 8174 });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${srv.port}/blank.html`);
    // 二分木と、スレッドのプール（ADR-023 追記（ライブラリ））
    for (const name of ['14_binary_tree.java', '38_thread_pool.java']) {
      const p = samples().find(s => s.name === name);
      assert.ok(p, name);
      const inBrowser = await page.evaluate(async ({ src, stdin }) => {
        const m = await import('./java-interpreter.js');
        const r = m.run(src, { stdin });
        const dbg = m.createDebugger(r);
        let stops = 0;
        for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) stops++;
        return { status: r.status, output: r.output, stderr: r.stderr, events: r.trace.length, stops, json: JSON.stringify(m.traceToJSON(r.trace)).length, version: m.VERSION };
      }, p);
      const r = lib.run(p.src, { stdin: p.stdin });
      const dbg = lib.createDebugger(r);
      let stops = 0;
      for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) stops++;
      assert.deepEqual(inBrowser, { status: r.status, output: r.output, stderr: r.stderr, events: r.trace.length, stops, json: JSON.stringify(lib.traceToJSON(r.trace)).length, version: VERSION }, name);
    }

    await page.goto(`http://127.0.0.1:${srv.port}/example.html`);
    await page.waitForFunction(() => document.querySelectorAll('#rows tr').length > 0);
    assert.equal(await page.textContent('#status'), 'ok');
    assert.equal(await page.textContent('#output'), '9');
    const rows = await page.locator('#rows tr').count();
    assert.ok(rows > 10, `表の行が少ない（${rows}）`);
    await page.fill('#code', 'import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n'
      + '        int x = new Scanner(System.in).nextInt();\n        System.out.println(10 / x);\n    }\n}\n');
    await page.fill('#stdin', '0');
    await page.click('#run');
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'runtime-error');
    assert.match(await page.textContent('#output'), /java\.lang\.ArithmeticException: \/ by zero \(line 6\)/);
    // スレッド：thread の欄にスレッドの名前、標準エラーの行は出力の後
    await page.fill('#code', THREADS);
    await page.fill('#stdin', '');
    await page.click('#run');
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'ok');
    assert.equal(await page.textContent('#output'), [...THREADS_REAL.output, ...THREADS_REAL.stderr].join('\n'));
    assert.ok(await page.locator('#rows td', { hasText: 'Thread-1' }).count() > 0, 'thread の欄がない');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.ctx.dispose();
  }
});

test('ADR-017：サイトのビルドは web/lib/ に利用例と配布物を置く。公開のワークフローは、それを Release に出した版に置き換える', () => {
  const ci = read('.github/workflows/deploy.yml');
  const build = ci.indexOf('run: node scripts/build.mjs');
  const fetch = ci.indexOf('run: node scripts/lib-releases.mjs fetch web/lib');
  const upload = ci.indexOf('uses: actions/upload-pages-artifact');
  assert.ok(build > 0 && fetch > build && upload > fetch, '公開のワークフローが、ビルドのあと・アップロードの前に Release の版を取ってきていない');
  assert.match(ci.slice(build, upload), /if: github\.event_name == 'workflow_dispatch'\n\s+env:\n\s+GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(read('scripts/build.mjs'), /copyFileSync\(join\(ROOT, 'lib\/example\.html'\), join\(WEB, 'lib\/example\.html'\)\)/);
  // git に入らない（Release に付ける）
  assert.match(read('.gitignore'), /^dist\/$/m);
  assert.equal(execFileSync('git', ['-C', ROOT, 'check-ignore', 'dist/java-interpreter.js'], { encoding: 'utf8' }).trim(), 'dist/java-interpreter.js');
});
