/**
 * adr-examples.test.js — ADR の「利用者に見える例」をそのままテストにしたもの
 *
 * テスト名に ADR 番号を付ける。例は ADR の本文と同じプログラム・同じ結果にする。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinConsoleLines } from 'js-interpreter/core';
import { JavaDebugger } from '../src/engine/java-debugger.js';
import { javaValueModel, localizeJavaError } from '../src/lang/java.js';
import * as javai from '../src/lib/java-interpreter.js';

const main = (body, extra = '') => `public class Main {\n    public static void main(String[] args) {\n${body}\n    }\n}\n${extra}`;
const output = (src) => joinConsoleLines(new JavaDebugger(src).consoleLogs).map(l => l.text);
const stops = (src) => {
  const dbg = new JavaDebugger(src);
  const out = [];
  while (!dbg.humanStep().done) {
    const e = dbg.getCurrentEvent();
    out.push({ line: e.loc.line, vars: e.frameEnvs.at(-1) ?? {} });
  }
  return out;
};
const compileError = (src) => {
  try { new JavaDebugger(src); } catch (e) { return e; }
  return null;
};

test('ADR-002 例 1：整数の割り算は切り捨て、int はあふれると負になる', () => {
  assert.deepEqual(output(main([
    '        int a = 7 / 2;',
    '        double b = 7 / 2.0;',
    '        int over = Integer.MAX_VALUE + 1;',
    '        System.out.println(a + " " + b + " " + over);',
  ].join('\n'))), ['3 3.5 -2147483648']);
});

test('ADR-002 例 2：変数のビューで、int の 3 と double の 3.0 は書き分けられる', () => {
  const s = stops(main('        int i = 3;\n        double d = 3;'));
  const vars = s.at(-1).vars;
  assert.equal(javaValueModel.literal(vars.i), '3');
  assert.equal(javaValueModel.literal(vars.d), '3.0');
});

test('ADR-002 例 3：文字列の == は同じオブジェクトかを比べる（リテラルは共有される）', () => {
  assert.deepEqual(output(main([
    '        String s1 = "hello";',
    '        String s2 = "hel" + "lo";',
    '        String part = "hel";',
    '        String s3 = part + "lo";',
    '        System.out.println((s1 == s2) + " " + (s1 == s3) + " " + s1.equals(s3));',
  ].join('\n'))), ['true false true']);
});

test('ADR-002 例 4：配列は参照。別の変数から変えると、元の変数からも変わって見える', () => {
  const s = stops(main('        int[] x = {1, 2, 3};\n        int[] y = x;\n        y[0] = 100;'));
  const last = s.at(-1).vars;
  assert.equal(last.x[0], 100);
  assert.equal(last.x, last.y);   // スナップショットでも同じ配列を指す
});

test('ADR-003 例 1：拡張 for は各回で止まり、その時点で v がその回の値になっている', () => {
  const s = stops(main('        int[] a = {5, 7};\n        int sum = 0;\n        for (int v : a) {\n            sum += v;\n        }'));
  assert.deepEqual(s.map(x => [x.line, x.vars.v ?? null, x.vars.sum ?? null]), [
    [3, null, null], [4, null, 0],
    [5, 5, 0], [6, 5, 5],
    [5, 7, 5], [6, 7, 12],
  ]);
});

test('ADR-003 例 2：catch で捕まえた所と、switch の当てはまった case で止まる', () => {
  const s1 = stops(main('        try {\n            int z = 1 / 0;\n        } catch (ArithmeticException e) {\n            System.out.println("caught");\n        }'));
  assert.deepEqual(s1.map(x => x.line), [5, 6]);
  const s2 = stops(main('        int k = 2;\n        switch (k) {\n            case 1: k = 10; break;\n            case 2: k = 20; break;\n        }'));
  assert.deepEqual(s2.map(x => x.line), [3, 6, 6]);
});

test('ADR-004 例 1：型の合わない代入は、実行する前にコンパイルエラーになる', () => {
  const e = compileError(main('        System.out.println("start");\n        int x = 3.5;'));
  assert.equal(e?.name, 'CompileError');
  assert.equal(e.line, 4);
  assert.match(e.message, /double の値を int の変数に入れると、値が失われるおそれがあります/);
  assert.equal(e.javac, 'incompatible types: possible lossy conversion from double to int');
});

test('ADR-004 例 2：実行されない場所の誤り（宣言していない変数）も見つける', () => {
  const e = compileError(main('        int x = 1;\n        if (x > 5) {\n            System.out.println(y);\n        }'));
  assert.equal(e?.name, 'CompileError');
  assert.equal(e.line, 5);
  assert.match(e.message, /「y」という変数は宣言されていません/);
});

test('ADR-004 例 3：if (x = 1) は、= と == の取り違えを知らせる', () => {
  const e = compileError(main('        int x = 1;\n        if (x = 1) { }'));
  assert.match(e.message, /「=」ではなく「==」を使います/);
  assert.equal(e.javac, 'incompatible types: int cannot be converted to boolean');
});

test('ADR-002 例 5：コールスタック・メモリのビューで、変数名の前に宣言の型が出る（int a・double b・String s・int[] x）', async () => {
  const { createJavaProfile } = await import('../src/lang/java.js');
  const profile = createJavaProfile({});
  const dbg = new JavaDebugger(main('        int a = 1;\n        double b = 2;\n        String s = "x";\n        int[] x = {1};\n        x[0] = 2;'));
  const ev = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'AssignmentExpression').at(-1);
  const frame = ev.callStack.at(-1);
  assert.deepEqual(['args', 'a', 'b', 's', 'x'].map(n => profile.varType(n, frame, ev.callStack)), ['String[]', 'int', 'double', 'String', 'int[]']);
});

test('ADR-002 例 6：メモリのビューで、String はヒープの箱。同じリテラルは同じ箱、new String は別の箱', async () => {
  const { javaValueModel: m } = await import('../src/lang/java.js');
  const dbg = new JavaDebugger(main('        String s1 = "hello";\n        String s2 = "hello";\n        String s3 = new String("hello");\n        int n = 0;'));
  const vars = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration').at(-1).frameEnvs.at(-1);
  assert.ok(m.onHeap(vars.s1));
  assert.equal(vars.s1, vars.s2);
  assert.notEqual(vars.s1, vars.s3);
  assert.equal(m.label(vars.s1), 'String');
  assert.equal(m.literal(vars.s3), '"hello"');
});

test('ADR-005 例 1：nextInt のあとの nextLine は行の残り（空）を返す', () => {
  const src = 'import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        String rest = sc.nextLine();\n        String line = sc.nextLine();\n        System.out.println(n + "[" + rest + "][" + line + "]");\n    }\n}\n';
  const dbg = new JavaDebugger(src, { stdin: '12\nhello\n' });
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['12[][hello]']);
});

test('ADR-005 例 2：数として読めない入力・入力の終わり・import の忘れ', () => {
  const read = (body, stdin, imp = 'import java.util.Scanner;\n') => {
    try { new JavaDebugger(`${imp}public class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n${body}\n    }\n}\n`, { stdin }); return null; } catch (e) { return e; }
  };
  assert.match(read('        int a = sc.nextInt();', 'five').message, /入力欄の値を、読もうとした型（int など）として読めませんでした。java\.util\.InputMismatchException$/);
  assert.match(read('        String a = sc.nextLine();', '').message, /入力欄に、読む値（行）がもうありません。java\.util\.NoSuchElementException: No line found$/);
  const e = read('', '', '');
  assert.equal(e.name, 'CompileError');
  assert.equal(e.javac, 'cannot find symbol');
});

test('ADR-004 例 4：if の片方だけで値を入れた変数を使うと、実行する前にコンパイルエラー（条件が真でも）', () => {
  const e = compileError(main('        int y;\n        boolean c = true;\n        if (c) {\n            y = 1;\n        }\n        System.out.println(y);'));
  assert.equal(e?.name, 'CompileError');
  assert.equal(e.line, 8);
  assert.equal(e.javac, 'variable y might not have been initialized');
  // else でも値を入れれば通る
  assert.equal(compileError(main('        int y;\n        if (true) {\n            y = 1;\n        } else {\n            y = 2;\n        }\n        System.out.println(y);')), null);
});

test('ADR-006 例 1：値の書き方（long に L を付けない・double は Double.toString・char・String のエスケープ・配列・オブジェクト）', async () => {
  const { javaValueModel: m } = await import('../src/lang/java.js');
  const dbg = new JavaDebugger(main('        long big = 10000000000L;\n        double d = 1e10;\n        char c = \'a\';\n        String s = "hi\\n";\n        int[] a = {1, 2, 3};\n        int z = 0;'));
  const v = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration').at(-1).frameEnvs.at(-1);
  assert.deepEqual([v.big, v.d, v.c, v.s].map(x => m.literal(x)), ['10000000000', '1.0E10', "'a'", '"hi\\n"']);
  assert.equal(m.label(v.a), 'int[3]');
  assert.deepEqual(m.brackets(v.a), ['{', '}']);
});

test('ADR-006 例 2：英語表示は javac・JVM と同じ文面', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const en = (src) => { try { new JavaDebugger(src); } catch (e) { return [e.name, localizeJavaError(e.message, 'en')]; } return null; };
  assert.deepEqual(en(main('        System.out.println("start");\n        int x = 3.5;')),
    ['CompileError', 'Compile error (line 4): incompatible types: possible lossy conversion from double to int']);
  assert.deepEqual(en(main('        int x = 3\n        x++;')), ['SyntaxError', "Syntax error (line 3): ';' expected"]);
  assert.deepEqual(en(main('        int z = 0;\n        System.out.println(5 / z);')),
    ['ExecutionError', 'Exception in thread "main" java.lang.ArithmeticException: / by zero (line 4)']);
});

test('ADR-006 例 3：NullPointerException は何が null だったかを書く（日本語・英語）', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const src = main('        Node n = new Node();\n        System.out.println(n.next.value);', 'class Node {\n    int value;\n    Node next;\n}\n');
  let e;
  try { new JavaDebugger(src); } catch (x) { e = x; }
  assert.equal(e.message, '実行時エラー（4行目）: 「n.next」が null（何も指していない）なので、フィールド value を読めません。java.lang.NullPointerException: Cannot read field "value" because "n.next" is null');
  assert.equal(localizeJavaError(e.message, 'en'), 'Exception in thread "main" java.lang.NullPointerException: Cannot read field "value" because "n.next" is null (line 4)');
});

test('ADR-006 例 4：入力欄の見出しは Scanner の文言', async () => {
  const { createJavaProfile } = await import('../src/lang/java.js');
  const p = createJavaProfile({});
  assert.equal(p.inputText.ja.label, '入力（Scanner で読みます。空白や改行で区切ります）');
  assert.ok(p.supportsInput);
});

test('ADR-007 例：ArrayList の表示・remove の 2 つの意味・Integer の ==', async () => {
  const { javaValueModel: m } = await import('../src/lang/java.js');
  const src = 'import java.util.ArrayList;\n\npublic class Main {\n    public static void main(String[] args) {\n        ArrayList<Integer> scores = new ArrayList<>();\n        scores.add(70);\n        scores.add(85);\n        scores.add(1, 90);\n        System.out.println(scores);\n        scores.remove(0);\n        scores.remove(Integer.valueOf(85));\n        System.out.println(scores);\n        Integer a = 1000, b = 1000;\n        System.out.println((a == b) + " " + a.equals(b));\n    }\n}\n';
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['[70, 90, 85]', '[90]', 'false true']);
  const list = dbg.trace.find(e => e.phase === 'exit' && e.nodeType === 'ExpressionStatement' && e.loc.line === 8).frameEnvs.at(-1).scores;
  assert.equal(m.label(list), 'ArrayList<Integer>(3)');
  assert.deepEqual(m.brackets(list), ['[', ']']);
});

test('ADR-008 例：enum の表示・switch 式・インターフェースの new はコンパイルエラー', async () => {
  const { javaValueModel: m } = await import('../src/lang/java.js');
  const src = 'public class Main {\n    enum Color { RED, GREEN, BLUE }\n\n    public static void main(String[] args) {\n        Color c = Color.GREEN;\n        System.out.println(c + " " + c.ordinal());\n        String s = switch (c) { case RED -> "赤"; case GREEN -> "緑"; case BLUE -> "青"; };\n        System.out.println(s);\n    }\n}\n';
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['GREEN 1', '緑']);
  const c = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration').at(-1).frameEnvs.at(-1).c;
  assert.equal(m.literal(c), 'Color.GREEN');
  const e = compileError(main('        Shape s = new Shape();', 'interface Shape {\n    double area();\n}\n'));
  assert.equal(e.javac, 'Shape is abstract; cannot be instantiated');
});

test('ADR-009 例：HashMap の順序と表示・null を int に取り出す・繰り返しの途中で変える・マップを拡張 for で回す', async () => {
  const { javaValueModel: m } = await import('../src/lang/java.js');
  const src = [
    'import java.util.*;',
    '',
    'public class Main {',
    '    public static void main(String[] args) {',
    '        Map<String, Integer> count = new HashMap<>();',
    '        for (String w : "the cat sat on the mat".split(" ")) {',
    '            count.put(w, count.getOrDefault(w, 0) + 1);',
    '        }',
    '        System.out.println(count);',
    '        Set<String> seen = new HashSet<>(count.keySet());',
    '        System.out.println(seen);',
    '        int n = count.get("dog");',
    '    }',
    '}',
    '',
  ].join('\n');
  const err = compileError(src);   // 実行時エラーで止まる（途中までのトレースを持つ）
  // 本物の Java と同じ順序（ハッシュ表の並び。入れた順ではない）
  assert.deepEqual(joinConsoleLines(err.partialConsoleLogs).map(l => l.text), ['{the=2, mat=1, cat=1, sat=1, on=1}', '[the, mat, cat, sat, on]']);
  // 本物と同じ文面の NullPointerException（日本語の説明では、何が null だったかを書く）
  assert.match(err.message, /Cannot invoke "java\.lang\.Integer\.intValue\(\)" because the return value of "java\.util\.Map\.get\(Object\)" is null/);
  assert.match(err.message, /int の値を取り出せません/);
  // 画面では、マップは辞書（"the": 2）、集合はリストと同じかっこで見せる
  const env = err.partialTrace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration' && e.loc.line === 10).at(-1).frameEnvs.at(-1);
  assert.equal(m.kind(env.count), 'mapping');
  assert.equal(m.label(env.count), 'HashMap<String, Integer>(5)');
  assert.deepEqual(m.entries(env.count).map(([k, v]) => `${k}: ${m.literal(v)}`), ['"the": 2', '"mat": 1', '"cat": 1', '"sat": 1', '"on": 1']);
  assert.equal(m.label(env.seen), 'HashSet<String>(5)');
  assert.deepEqual(m.brackets(env.seen), ['[', ']']);

  // 繰り返しの途中で集合から除くと ConcurrentModificationException
  const cme = compileError([
    'import java.util.*;', '', 'public class Main {', '    public static void main(String[] args) {',
    '        Set<String> names = new HashSet<>(List.of("Alice", "Bob", "Carol"));',
    '        for (String n : names) {', '            if (n.startsWith("A")) {', '                names.remove(n);', '            }', '        }',
    '    }', '}', '',
  ].join('\n'));
  assert.match(cme.message, /java\.util\.ConcurrentModificationException/);
  // マップをそのまま拡張 for で回すのはコンパイルエラー
  const e = compileError('import java.util.*;\n' + main('        Map<String, Integer> m = new HashMap<>();\n        for (String k : m) System.out.println(k);'));
  assert.equal(e.javac, 'for-each not applicable to expression type');
});

test('ADR-010 例：ラムダ式の呼び出しと「人」のステップ・外側の変数の入れ直し・var', () => {
  const src = [
    'import java.util.*;',
    'import java.util.function.*;',
    '',
    'public class Main {',
    '    public static void main(String[] args) {',
    '        List<Integer> xs = new ArrayList<>(List.of(3, 1, 2));',
    '        xs.sort((a, b) -> a - b);',
    '        xs.forEach(x -> System.out.println(x * 10));',
    '        Function<Integer, Integer> square = x -> x * x;',
    '        int s = square.apply(5);',
    '        System.out.println(xs + " " + s);',
    '    }',
    '}',
    '',
  ].join('\n');
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['10', '20', '30', '[1, 2, 3] 25']);
  // 「人」のステップ：forEach の各回で、ラムダ式の呼び出し（8 行目）→ 本体（lambda のフレーム）→ 戻り、に止まる
  const stops = [];
  while (!dbg.humanStep().done) {
    const e = dbg.getCurrentEvent();
    stops.push(`${e.loc.line}:${e.callStack.at(-1).name}`);
  }
  const forEachStops = stops.filter(x => x.startsWith('8:'));
  assert.deepEqual(forEachStops, Array(3).fill(['8:main', '8:lambda', '8:main']).flat());
  // コールスタックのビューで、ラムダ式の値は ƒ x -> x * x と見せる
  const sq = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration' && e.loc.line === 9).at(-1).frameEnvs.at(-1).square;
  assert.equal(javaValueModel.kind(sq), 'function');
  assert.equal(sq.name, 'x -> x * x');

  // 外側の変数をラムダ式の中で入れ直す・入れ直した変数を使うのはコンパイルエラー
  const e1 = compileError('import java.util.*;\n' + main('        int sum = 0;\n        List<Integer> xs = List.of(1, 2);\n        xs.forEach(x -> sum += x);'));
  assert.equal(e1.javac, 'local variables referenced from a lambda expression must be final or effectively final');
  const e2 = compileError('import java.util.function.*;\n' + main('        var f = (Integer x) -> x;'));
  assert.equal(e2.javac, 'cannot infer type for local variable f');
});

test('ADR-011 例：ストリームは要素ごとに filter → map → forEach と進む・Optional の表示・count は long', () => {
  const src = [
    'import java.util.*;',
    'import java.util.stream.*;',
    '',
    'public class Main {',
    '    public static void main(String[] args) {',
    '        List<String> words = List.of("banana", "kiwi", "fig");',
    '        words.stream()',
    '            .filter(w -> w.length() > 3)',
    '            .map(w -> w.toUpperCase())',
    '            .forEach(w -> System.out.println(w));',
    '        Optional<String> first = words.stream().filter(w -> w.startsWith("k")).findFirst();',
    '        System.out.println(first + " " + words.stream().count());',
    '    }',
    '}',
    '',
  ].join('\n');
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['BANANA', 'KIWI', 'Optional[kiwi] 3']);
  // 「人」のステップでラムダ式に入る行の順：banana は 8→9→10、kiwi も 8→9→10、fig は 8 だけ（filter で落ちる）
  const lines = [];
  while (!dbg.humanStep().done) {
    const e = dbg.getCurrentEvent();
    if (e.callStack.at(-1).name === 'lambda' && e.loc.line <= 10) lines.push(e.loc.line);
  }
  assert.deepEqual(lines, [8, 9, 10, 8, 9, 10, 8]);
  // Optional は Optional[kiwi] の形で見せる
  const first = dbg.trace.filter(e => e.phase === 'exit' && e.nodeType === 'VariableDeclaration' && e.loc.line === 11).at(-1).frameEnvs.at(-1).first;
  assert.deepEqual(javaValueModel.brackets(first), ['Optional[', ']']);
  // count() は long なので、int に入れるとコンパイルエラー
  const e = compileError('import java.util.*;\n' + main('        List<Integer> xs = List.of(1, 2);\n        int c = xs.stream().count();'));
  assert.equal(e.javac, 'incompatible types: possible lossy conversion from long to int');
});

test('ADR-003 追記：型の名前（System・Math）と System.out はトレースに記録しない。Math.PI のような値は記録する', () => {
  const dbg = new JavaDebugger(main('        System.out.println(Math.abs(-3) + Math.PI);'));
  const exits = dbg.trace.filter(e => e.phase === 'exit');
  // 型の名前は値を持つ式ではない（式評価のビューで class System.out.println(…) と置き換わっていた）
  assert.deepEqual(exits.filter(e => e.nodeType === 'Identifier'), []);
  assert.ok(exits.some(e => e.nodeType === 'MemberExpression' && Math.abs((e.value?.v ?? e.value) - Math.PI) < 1e-12), 'Math.PI の値が記録されていない');
});

test('ADR-006 追記：コード表示の色分けで、文字列の中の // をコメントにせず、16 進・指数の数と注釈を拾う', async () => {
  const { createJavaProfile } = await import('../src/lang/java.js');
  const tokens = createJavaProfile({}).syntaxTokens;
  // 画面（JSVisualizer の code-view）と同じ手順：先頭 2 つ（文字列・コメント）はエスケープの前に、残りはあとに当てる
  const highlight = (src) => {
    const ph = [];
    let s = src;
    for (const { cls, re } of tokens.slice(0, 2)) s = s.replace(re, (m) => `\x00x${ph.push(`<${cls}>${m}</${cls}>`) - 1}\x00`);
    for (const { cls, re } of tokens.slice(2)) s = s.replace(re, (_, g) => `\x00x${ph.push(`<${cls}>${g}</${cls}>`) - 1}\x00`);
    return s.replace(/\x00x(\d+)\x00/g, (_, i) => ph[Number(i)]);
  };
  assert.equal(highlight('String u = "http://x"; // ok'),
    'String u = <tok-string>"http://x"</tok-string>; <tok-comment>// ok</tok-comment>');
  assert.match(highlight('int a = 0x1F;'), /<tok-number>0x1F<\/tok-number>/);
  assert.match(highlight('double b = 1.5e3;'), /<tok-number>1\.5e3<\/tok-number>/);
  assert.match(highlight('@Override'), /<tok-keyword>@Override<\/tok-keyword>/);
});

test('ADR-012 例：変わっていない long[] は「変わった」と強調されない（変わったときだけ強調される）', async () => {
  const { setLanguage } = await import('js-visualizer/src/lang/index.js');
  const { DebuggerAdapter } = await import('js-visualizer/src/core/debugger-adapter.js');
  const { createJavaProfile } = await import('../src/lang/java.js');
  setLanguage(createJavaProfile({}));
  const adapter = new DebuggerAdapter();
  let state = null;
  adapter.addEventListener('step', (e) => { state = e.detail; });
  adapter.load(main([
    '        long[] memo = new long[4];',
    '        memo[1] = 1;',
    '        for (int i = 2; i < 4; i++) {',
    '            memo[i] = memo[i - 1] + memo[i - 2];',
    '        }',
  ].join('\n')));
  const dbg = adapter.getDebugger();
  const contents = () => JSON.stringify((dbg.getCurrentEvent().frameEnvs.at(-1)?.memo ?? []).map(String));
  let prev = '[]', flagged = 0, onlyI = 0;
  while (!dbg.humanStep().done) {
    adapter.moveTo(dbg.cursor);
    const now = contents();
    // 画面が memo を「変わった」とするのは、memo の中身が前のステップと違うときだけ
    assert.equal(state.changedVars.includes('memo'), now !== prev, `${dbg.getCurrentEvent().loc.line} 行目：${prev} → ${now}`);
    if (state.changedVars.includes('memo')) flagged++;
    if (state.changedVars.join() === 'i') onlyI++;
    prev = now;
  }
  assert.equal(flagged, 4);       // 作ったとき・memo[1] = 1・memo[2]・memo[3]
  assert.ok(onlyI >= 2);          // i だけが変わるステップでは i だけが強調される
});

test('ADR-013 例：止まる再帰は sum(1000) まで動く。止まらない再帰は上限（ADR-016 で 1,200 段 → 2,000 段）で、本物はもっと深く動くと説明して止まる', () => {
  const sum = (n) => main(`        System.out.println(sum(${n}));`).replace('public class Main {\n',
    'public class Main {\n    static int sum(int n) {\n        if (n == 0) return 0;\n        return n + sum(n - 1);\n    }\n');
  assert.deepEqual(output(sum(1000)), ['500500']);
  const err = (() => { try { new JavaDebugger(main('        down(0);', '').replace('public class Main {\n',
    'public class Main {\n    static void down(int k) {\n        down(k + 1);\n    }\n')); } catch (e) { return e; } return null; })();
  assert.ok(err, '止まらない再帰はエラーになる');
  assert.match(err.message, /このツールで扱える深さは 2,000 段までです/);
  assert.match(err.message, /止まる再帰なら、本物の Java ではもっと深くまで動きます/);
  assert.match(err.message, /java\.lang\.StackOverflowError/);
});

test('ADR-014 例：sum(1000) の記録で、外側のフレームを毎回は写さない（ステップ実行できるまでが速い。表示は変わらない）', async () => {
  const { Scope } = await import('js-interpreter/core');
  const src = main('        System.out.println(sum(1000));').replace('public class Main {\n',
    'public class Main {\n    static int sum(int n) {\n        if (n == 0) return 0;\n        return n + sum(n - 1);\n    }\n');
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    const dbg = new JavaDebugger(src);
    assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['500500']);
    // 前はイベントごとに全フレーム（イベント 2.6 万 × 平均 500 段 ≒ 1,300 万回）。今はイベントごとに一番内側の 1〜2 回
    assert.ok(calls < dbg.trace.length * 3, `フレームを写した回数 ${calls}（イベント ${dbg.trace.length}）`);
  } finally { Scope.prototype.snapshotFrom = orig; }
});

// ── ADR-015：自作の総称クラス・総称メソッド ──
const GENERICS = (body) => `import java.util.function.Function;
public class Main {
    static class Box<T> {
        private T value;
        Box(T value) { this.value = value; }
        T get() { return value; }
        void set(T v) { value = v; }
        <R> Box<R> map(Function<T, R> f) { return new Box<>(f.apply(value)); }
    }
    static <T extends Comparable<T>> T max(T a, T b) {
        if (a.compareTo(b) >= 0) return a;
        return b;
    }
    static <T extends Comparable<T>> T max3(T a, T b, T c) {
        return max(max(a, b), c);
    }
    public static void main(String[] args) {
${body}
    }
}
`;
/** 名前が name のフレームに入った最初のイベントの、フレームの名前・変数の型（言語プロファイルの varType）・値の見出し */
async function frameView(src, name) {
  const { createJavaProfile } = await import('../src/lang/java.js');
  const profile = createJavaProfile({});
  const dbg = new JavaDebugger(src);
  const evs = dbg.trace.filter(e => e.callStack.at(-1)?.name === name);
  assert.ok(evs.length, `フレーム ${name} がない（${[...new Set(dbg.trace.map(e => e.callStack.at(-1)?.name))].join(', ')}）`);
  const ev = evs.at(-1);
  const frame = ev.callStack.at(-1);
  const vars = ev.frameEnvs.at(-1);
  return Object.fromEntries(Object.keys(vars).map(k => [k, `${profile.varType(k, frame, ev.callStack)} ${k}`]));
}

test('ADR-015 例 1：総称メソッドの呼び出しは、決まった型引数つきの名前（<Integer>max）で、変数は実際の型（Integer a）', async () => {
  const src = GENERICS('        int x = max(3, 5);\n        String s = max("cat", "dog");');
  assert.deepEqual(await frameView(src, '<Integer>max'), { a: 'Integer a', b: 'Integer b' });
  assert.deepEqual(await frameView(src, '<String>max'), { a: 'String a', b: 'String b' });
});

test('ADR-015 例 2：総称クラスの値は Box<String>{…}、コンストラクタのフレームは Box<String>、メソッドの T は String', async () => {
  const src = GENERICS('        Box<String> box = new Box<>("Java");\n        box.set("Go");\n        System.out.println(box.get());');
  assert.deepEqual(output(src), ['Go']);
  assert.deepEqual(await frameView(src, 'Box<String>'), { this: 'Box<String> this', value: 'String value' });
  assert.deepEqual(await frameView(src, 'set'), { this: 'Box<String> this', v: 'String v' });
  const box = new JavaDebugger(src).trace.filter(e => e.callStack.at(-1)?.name === 'main').at(-1).frameEnvs.at(-1).box;
  assert.equal(javaValueModel.label(box), 'Box<String>');
  assert.deepEqual(javaValueModel.brackets(box), ['Box<String>{', '}']);
});

test('ADR-015 例 3：型引数を書いた呼び出し・総称メソッドの中からの呼び出し・ラムダ式から決まる型引数も、実際の型で見せる', async () => {
  const src = GENERICS('        Integer y = Main.<Integer>max(7, 2);\n        double d = max3(1.5, 4.0, 2.5);\n        Box<Integer> n = new Box<>("abc").map(s -> s.length());\n        System.out.println(y + " " + d + " " + n.get());');
  assert.deepEqual(output(src), ['7 4.0 3']);
  const names = new Set(new JavaDebugger(src).trace.map(e => e.callStack.at(-1)?.name));
  for (const n of ['<Integer>max', '<Double>max3', '<Double>max', '<Integer>map', 'Box<Integer>']) assert.ok(names.has(n), `${n} がない（${[...names].join(', ')}）`);
  assert.ok(![...names].some(n => /<[A-Z]>|<R>/.test(n ?? '')), '型パラメータの名前のままのフレームがある');
});

test('ADR-015 例 4：T の値どうしを > で比べるのはコンパイルエラー（compareTo を使う）', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const e = compileError(`public class Main {
    static <T> T bigger(T a, T b) {
        if (a > b) return a;
        return b;
    }
    public static void main(String[] args) {
        System.out.println(bigger(3, 5));
    }
}
`);
  assert.equal(e.message, 'コンパイルエラー（3行目）: 「>」で比べられるのは数どうしだけです（T と T）');
  assert.equal(localizeJavaError(e.message, 'en'), "Compile error (line 3): bad operand types for binary operator '>'");
});

test('ADR-015 例 5：max(3, "a") は T が 1 つに決まらないのでコンパイルエラー', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const e = compileError(GENERICS('        System.out.println(max(3, "a"));'));
  assert.match(e.message, /メソッド max の型パラメータ T が 1 つに決まりません（Integer と String。T は Comparable<T> の条件を満たす 1 つの型です）/);
  assert.match(localizeJavaError(e.message, 'en'), /method max in class Main cannot be applied to given types;$/);
});

// ADR-016：呼び出しの深さの上限を 2,000 段にする（画面の最大ステップ数 50,000 の中で、止まる再帰をできるだけ深く動かし、
// 止まらない再帰はどの形でも StackOverflowError で止める）
const SCREEN_STEPS = 50_000;   // 画面（JSVisualizer の debugger-adapter.js）の最大ステップ数
const withMethod = (method, call) => main(`        ${call}`).replace('public class Main {\n', `public class Main {\n${method}\n`);

test('ADR-016 例 1：止まる再帰は、画面の最大ステップ数の中で sum(1900) まで動く', () => {
  const src = withMethod('    static int sum(int n) {\n        if (n == 0) return 0;\n        return n + sum(n - 1);\n    }', 'System.out.println(sum(1900));');
  const dbg = new JavaDebugger(src, { maxSteps: SCREEN_STEPS });
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['1805950']);
});

test('ADR-016 例 2：止まらない再帰は、1 段の処理が多い形でも、最大ステップ数より先に StackOverflowError（2,000 段）で止まる', () => {
  const forms = {
    'println してから再帰': ['    static void count(int n) {\n        System.out.println(n);\n        count(n - 1);\n    }', 'count(3);'],
    'fib の基底の誤り': ['    static int fib(int n) {\n        if (n == 1) return 1;\n        return fib(n - 1) + fib(n - 2);\n    }', 'System.out.println(fib(5));'],
    '奇数で基底を飛び越す': ['    static int f(int n) {\n        if (n == 0) return 0;\n        return n + f(n - 2);\n    }', 'System.out.println(f(5));'],
    'ローカル変数が 2 つ': ['    static int f(int n) {\n        int a = n * 2;\n        int b = a + 1;\n        return f(b);\n    }', 'System.out.println(f(1));'],
  };
  for (const [name, [method, call]] of Object.entries(forms)) {
    const err = (() => { try { new JavaDebugger(withMethod(method, call), { maxSteps: SCREEN_STEPS }); } catch (e) { return e; } return null; })();
    assert.ok(err, `${name}：エラーにならない`);
    assert.match(err.message, /このツールで扱える深さは 2,000 段までです/, `${name}：${err.message.slice(0, 60)}`);
    assert.match(err.message, /java\.lang\.StackOverflowError/);
  }
});

// ── ADR-018：ライブラリの準備で見つけたエンジンの抜けを直す ──

test('ADR-018 例 1：捕まえられなかった入れ子の例外の名前は、本物と同じ Main$BankException（日本語・英語）', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const src = [
    'public class Main {',
    '    static class BankException extends RuntimeException {',
    '        BankException(String m) { super(m); }',
    '    }',
    '    public static void main(String[] args) {',
    '        throw new BankException("not enough money");',
    '    }',
    '}',
    '',
  ].join('\n');
  let e;
  try { new JavaDebugger(src); } catch (x) { e = x; }
  assert.equal(localizeJavaError(e.message, 'en'), 'Exception in thread "main" Main$BankException: not enough money (line 6)');
  assert.match(e.message, /Main\$BankException/);
  assert.doesNotMatch(e.message, /Main\.BankException/);
});

test('ADR-018 例 2：入れ子のクラスの中から、外側のクラスの static のフィールド・メソッドを名前だけで使える（インスタンスのフィールドはコンパイルエラー）', () => {
  const src = [
    'public class Main {',
    '    static int count = 5;',
    '    static int twice(int x) { return x * 2; }',
    '    static class Counter {',
    '        int next() { count++; return twice(count); }',
    '    }',
    '    public static void main(String[] args) {',
    '        System.out.println(new Counter().next());',
    '    }',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(output(src), ['12']);
  const bad = src.replace('    static int count = 5;\n', '    static int count = 5;\n    int size;\n').replace('count++; return', 'size++; return');
  assert.equal(compileError(bad).javac, 'non-static variable size cannot be referenced from a static context');
});

test('ADR-018 例 3：Iterator で集合をたどって remove できる。変数のビューで it は Iterator の 1 語', () => {
  const src = [
    'import java.util.*;',
    '',
    'public class Main {',
    '    public static void main(String[] args) {',
    '        Set<Integer> set = new HashSet<>(List.of(5, 2, 8, 1, 4));',
    '        Iterator<Integer> it = set.iterator();',
    '        while (it.hasNext()) {',
    '            int x = it.next();',
    '            if (x % 2 == 0) it.remove();',
    '        }',
    '        System.out.println(set);',
    '    }',
    '}',
    '',
  ].join('\n');
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['[1, 5]']);
  const it = dbg.trace.findLast(e => e.frameEnvs.at(-1)?.it).frameEnvs.at(-1).it;
  assert.equal(javaValueModel.kind(it), 'string');
  assert.equal(javaValueModel.literal(it), 'Iterator');
});

test('ADR-018 例 4：Arrays.sort の範囲の形・addAll(位置, …)・to という名前・<> を引数から決める形が動く', () => {
  const src = 'import java.util.*;\n' + main([
    '        int[] a = {5, 4, 3, 2, 1};',
    '        Arrays.sort(a, 1, 4);',
    '        List<Integer> l = new ArrayList<>(List.of(1, 2));',
    '        l.addAll(1, List.of(7, 8));',
    '        int to = new ArrayList<>(List.of(10, 20)).get(0) + 1;',
    '        System.out.println(Arrays.toString(a) + " " + l + " " + to);',
  ].join('\n'));
  assert.deepEqual(output(src), ['[5, 2, 3, 4, 1] [1, 7, 8, 2] 11']);
});

// ── ADR-019：キュー・スタック・優先度つきキュー ──

test('ADR-019 例 1：並びは本物の println と同じ（ArrayDeque の push は左が先頭、Stack は右が上、PriorityQueue はヒープの配列の順）', () => {
  const src = 'import java.util.*;\n' + main([
    '        Deque<Integer> stack = new ArrayDeque<>();',
    '        stack.push(1); stack.push(2); stack.push(3);',
    '        System.out.println(stack);',
    '        Queue<Integer> q = new LinkedList<>();',
    '        q.offer(1); q.offer(2); q.offer(3); q.poll();',
    '        System.out.println(q);',
    '        Stack<Integer> s = new Stack<>();',
    '        s.push(1); s.push(2); s.push(3);',
    '        System.out.println(s);',
    '        PriorityQueue<Integer> pq = new PriorityQueue<>();',
    '        for (int x : new int[]{5, 1, 4, 2, 3}) pq.add(x);',
    '        System.out.println(pq);',
    '        System.out.println(pq.poll());',
  ].join('\n'));
  assert.deepEqual(output(src), ['[3, 2, 1]', '[2, 3]', '[1, 2, 3]', '[1, 2, 4, 5, 3]', '1']);
});

test('ADR-019 例 2：メモリのビューで stack は ArrayDeque<Integer>(3)、中身は [3, 2, 1] の並び', () => {
  const src = 'import java.util.*;\n' + main([
    '        Deque<Integer> stack = new ArrayDeque<>();',
    '        stack.push(1); stack.push(2); stack.push(3);',
    '        int n = stack.size();',
  ].join('\n'));
  const vars = stops(src).at(-1).vars;
  assert.equal(javaValueModel.kind(vars.stack), 'sequence');
  assert.equal(javaValueModel.label(vars.stack), 'ArrayDeque<Integer>(3)');
  assert.deepEqual([...vars.stack], [3, 2, 1]);
});

test('ADR-019 例 3：空の Stack の pop は EmptyStackException、空の ArrayDeque の pop は NoSuchElementException、poll は null', () => {
  const src = 'import java.util.*;\n' + main([
    '        System.out.println(new ArrayDeque<Integer>().poll());',
    '        try { new Stack<Integer>().pop(); } catch (RuntimeException e) { System.out.println(e); }',
    '        try { new ArrayDeque<Integer>().push(null); } catch (RuntimeException e) { System.out.println(e); }',
  ].join('\n'));
  assert.deepEqual(output(src), ['null', 'java.util.EmptyStackException', 'java.lang.NullPointerException']);
  const e = compileError('import java.util.*;\n' + main('        new ArrayDeque<Integer>().pop();'));
  assert.equal(e?.name, 'ExecutionError');
  assert.match(e.message, /java\.util\.NoSuchElementException/);
});

test('ADR-019 例 4：Queue の変数に push はコンパイルエラー（javac と同じ cannot find symbol）', () => {
  const e = compileError('import java.util.*;\n' + main([
    '        Queue<Integer> q = new LinkedList<>();',
    '        q.push(1);',
  ].join('\n')));
  assert.ok(e);
  assert.equal(e.line, 5);
  assert.equal(e.javac, 'cannot find symbol');
});

// ── ADR-020：record・可変長引数・try-with-resources・switch の型パターン ──

const RECORD_SRC = main([
  '        Point p = new Point(1, 2);',
  '        System.out.println(p + " " + p.x() + " " + p.equals(new Point(1, 2)));',
].join('\n')).replace('public class Main {\n', 'public class Main {\n    record Point(int x, int y) {}\n');

test('ADR-020 例 1：record は toString・equals・読み出しが本物と同じ。メモリのビューではクラスのインスタンスと同じ形。成分への代入はコンパイルエラー', () => {
  assert.deepEqual(output(RECORD_SRC), ['Point[x=1, y=2] 1 true']);
  const p = stops(RECORD_SRC).find(s => s.vars.p).vars.p;
  assert.equal(javaValueModel.label(p), 'Point');
  assert.deepEqual({ x: p.fields.x, y: p.fields.y }, { x: 1, y: 2 });
  const e = compileError(RECORD_SRC.replace('        System.out.println', '        p.x = 3;\n        System.out.println'));
  assert.equal(e?.javac, 'cannot assign a value to final variable x');
});

test('ADR-020 例 2：可変長引数は配列。sum(1, 2, 3) の xs は int[3]、sum() は長さ 0、配列もそのまま渡せる', () => {
  const src = withMethod([
    '    static int sum(int... xs) {',
    '        int s = 0;',
    '        for (int x : xs) s += x;',
    '        return s;',
    '    }',
  ].join('\n'), 'System.out.println(sum() + " " + sum(1, 2, 3) + " " + sum(new int[]{4, 5}));');
  assert.deepEqual(output(src), ['0 6 9']);
  const xs = stops(src).filter(s => s.vars.xs).map(s => s.vars.xs);
  assert.deepEqual([...new Set(xs)].map(a => [...a]), [[], [1, 2, 3], [4, 5]]);
  assert.equal(javaValueModel.label(xs.find(a => a.length === 3)), 'int[3]');
});

test('ADR-020 例 3：try (資源) は本体のあとで逆の順に close() する。自作の close() に「人」のステップが入る。本体の例外が残り、close() の例外は getSuppressed()', () => {
  const RES = [
    '    static class Res implements AutoCloseable {',
    '        String n;',
    '        Res(String n) { this.n = n; System.out.println("open " + n); }',
    '        public void close() {',
    '            System.out.println("close " + n);',
    '            if (n.equals("x")) throw new IllegalStateException("close " + n);',
    '        }',
    '    }',
  ].join('\n');
  const src = withMethod(RES, [
    'try (Res a = new Res("a"); Res b = new Res("b")) {',
    '            System.out.println("body");',
    '        }',
    '        try (Res x = new Res("x")) {',
    '            throw new RuntimeException("body");',
    '        } catch (RuntimeException e) {',
    '            System.out.println(e.getMessage() + " " + e.getSuppressed()[0].getMessage());',
    '        }',
  ].join('\n'));
  assert.deepEqual(output(src), ['open a', 'open b', 'body', 'close b', 'close a', 'open x', 'close x', 'body close x']);
  // 「人」のステップが close() の本体（6 行目）に入る
  assert.ok(stops(src).some(s => s.line === 6));
});

test('ADR-020 例 4：switch の型パターン。当てはまった case で止まり、パターンの変数が見える。default がなければコンパイルエラー', () => {
  const KIND = [
    '    static String kind(Object o) {',
    '        return switch (o) {',
    '            case null -> "null";',
    '            case Integer i when i > 10 -> "big " + i;',
    '            case Integer i -> "int " + i;',
    '            case String s -> "str " + s.length();',
    '            default -> "other";',
    '        };',
    '    }',
  ].join('\n');
  const src = withMethod(KIND, 'System.out.println(kind(42) + " " + kind(3) + " " + kind("hey") + " " + kind(null) + " " + kind(2.5));');
  assert.deepEqual(output(src), ['big 42 int 3 str 3 null other']);
  // case String s の行（7 行目）で止まり、変数のビューに s が出る
  const s = stops(src).find(x => x.line === 7 && x.vars.s);
  assert.equal(s?.vars.s.s, 'hey');
  const e = compileError(withMethod(KIND.replace('            default -> "other";\n', ''), 'kind(1);'));
  assert.equal(e?.javac, 'the switch expression does not cover all possible input values');
});

// ── ADR-021：自分の型を反復可能にする（Iterable・Iterator を実装したクラス） ──

const RANGE = [
  '    static class Range implements Iterable<Integer> {',
  '        final int lo, hi;',
  '        Range(int lo, int hi) { this.lo = lo; this.hi = hi; }',
  '        public Iterator<Integer> iterator() { return new RangeIterator(lo, hi); }',
  '    }',
  '    static class RangeIterator implements Iterator<Integer> {',
  '        int cur; final int hi;',
  '        RangeIterator(int lo, int hi) { this.cur = lo; this.hi = hi; }',
  '        public boolean hasNext() { return cur < hi; }',
  '        public Integer next() { return cur++; }',
  '    }',
].join('\n');
const rangeProgram = (body) => 'import java.util.*;\n' + main(body).replace('public class Main {\n', `public class Main {\n${RANGE}\n`);

test('ADR-021 例 1：自作の Iterable を拡張 for・while・forEach で回せる。書いていない remove() は UnsupportedOperationException', () => {
  const src = rangeProgram([
    '        int sum = 0;',
    '        for (int x : new Range(1, 4)) {',
    '            sum += x;',
    '        }',
    '        System.out.println(sum);',
    '        Iterator<Integer> it = new Range(0, 2).iterator();',
    '        while (it.hasNext()) System.out.println(it.next());',
    '        new Range(5, 7).forEach(x -> System.out.println(x));',
    '        try { it.remove(); } catch (UnsupportedOperationException e) { System.out.println(e); }',
  ].join('\n'));
  assert.deepEqual(output(src), ['6', '0', '1', '5', '6', 'java.lang.UnsupportedOperationException: remove']);
});

test('ADR-021 例 2：拡張 for の「人」のステップは iterator()・hasNext()・next() の中に入り、そのあとループ変数に止まる', () => {
  const src = rangeProgram([
    '        int sum = 0;',
    '        for (int x : new Range(1, 3)) {',
    '            sum += x;',
    '        }',
  ].join('\n'));
  const dbg = new JavaDebugger(src);
  const frames = [];
  while (!dbg.humanStep().done) {
    const e = dbg.getCurrentEvent();
    const top = e.callStack.at(-1).name;
    if (frames.at(-1) !== top) frames.push(top);
  }
  // main → iterator → main → hasNext → main → next → main（x = 1）→ … → hasNext（false）→ main
  // （iterator() の中で RangeIterator のコンストラクタに入って戻るので、続けて同じ名前は 1 つにまとめる）
  const seq = frames.filter(f => /^(iterator|hasNext|next)$/.test(f)).filter((f, i, a) => f !== a[i - 1]);
  assert.deepEqual(seq, ['iterator', 'hasNext', 'next', 'hasNext', 'next', 'hasNext']);
  const xs = stops(src).filter(s => s.vars.x !== undefined).map(s => s.vars.x);
  assert.deepEqual([...new Set(xs)], [1, 2]);
});

test('ADR-021 例 3：メモリのビューで、自作のイテレーターはインスタンス（RangeIterator）で、next() のたびに cur が増える', () => {
  const src = rangeProgram([
    '        Iterator<Integer> it = new Range(0, 3).iterator();',
    '        int a = it.next();',
    '        int b = it.next();',
  ].join('\n'));
  const s = stops(src).filter(x => x.vars.it && x.vars.b !== undefined).at(-1);
  assert.equal(javaValueModel.label(s.vars.it), 'RangeIterator');
  assert.equal(s.vars.it.fields.cur, 2);
});

test('ADR-021 例 4：iterator() を書かない・next() を書かない・ループ変数の型の誤りは javac と同じコンパイルエラー', () => {
  let e = compileError('import java.util.*;\n' + main('        System.out.println(1);', '').replace('public class Main {\n', 'public class Main {\n    static class R implements Iterable<Integer> { int n; }\n'));
  assert.equal(e?.javac, 'R is not abstract and does not override abstract method iterator() in Iterable');
  e = compileError('import java.util.*;\n' + main('        System.out.println(1);').replace('public class Main {\n', 'public class Main {\n    static class It implements Iterator<Integer> { public boolean hasNext() { return false; } }\n'));
  assert.equal(e?.javac, 'It is not abstract and does not override abstract method next() in Iterator');
  e = compileError(rangeProgram('        for (String s : new Range(1, 4)) { }'));
  assert.equal(e?.javac, 'incompatible types: Integer cannot be converted to String');
});

// ── ADR-022：java.util.Random（種を決めた乱数を本物と同じ列に） ──

test('ADR-022 例 1：種を決めた Random の列と Collections.shuffle(list, rnd) の並びは本物と同じ', () => {
  const src = 'import java.util.*;\n' + main([
    '        Random rnd = new Random(42);',
    '        System.out.println(rnd.nextInt(6) + 1);',
    '        rnd.nextInt(6);',
    '        System.out.println(rnd.nextInt());',
    '        System.out.println(rnd.nextDouble());',
    '        System.out.println(rnd.nextBoolean());',
    '        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3, 4, 5));',
    '        Collections.shuffle(xs, new Random(7));',
    '        System.out.println(xs);',
  ].join('\n'));
  assert.deepEqual(output(src), ['3', '-1360544799', '0.047939305137387644', 'true', '[5, 4, 1, 3, 2]']);
});

test('ADR-022 例 2：種を決めない new Random() は実行ごとに違う列。1 回の実行の中では、何度戻っても同じ値', () => {
  const src = 'import java.util.*;\n' + main([
    '        Random rnd = new Random();',
    '        for (int i = 0; i < 8; i++) System.out.println(rnd.nextInt(1000000));',
    '        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));',
    '        Collections.shuffle(xs);',
    '        System.out.println(xs);',
  ].join('\n'));
  const a = output(src), b = output(src);
  assert.notDeepEqual(a.slice(0, 8), b.slice(0, 8));
  for (const v of a.slice(0, 8)) assert.ok(+v >= 0 && +v < 1000000);
  assert.deepEqual(JSON.parse(a[8]).sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  // 1 回の実行（記録したトレース）の中では、最後まで進めて先頭に戻っても、同じ値を出す
  const dbg = new JavaDebugger(src);
  const first = joinConsoleLines(dbg.consoleLogs).map(l => l.text);
  while (!dbg.humanStep().done);
  dbg.reset?.();
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), first);
});

test('ADR-022 例 3：メモリのビューで、Random の値は Random の 1 語（中の種は見せない）', () => {
  const s = stops('import java.util.*;\n' + main('        Random rnd = new Random(42);\n        int x = rnd.nextInt(6);'));
  const vars = s.find(x => x.vars.x !== undefined).vars;
  assert.equal(javaValueModel.literal(vars.rnd), 'Random');   // Scanner と同じく、中を開かない 1 語の値
});

test('ADR-022 例 4：nextInt(0)・nextInt(5, 5) は本物と同じ例外と文面。import がなければ cannot find symbol', () => {
  const src = 'import java.util.*;\n' + main([
    '        Random rnd = new Random(1);',
    '        try { rnd.nextInt(0); } catch (IllegalArgumentException e) { System.out.println(e); }',
    '        try { rnd.nextInt(5, 5); } catch (IllegalArgumentException e) { System.out.println(e); }',
  ].join('\n'));
  assert.deepEqual(output(src), ['java.lang.IllegalArgumentException: bound must be positive', 'java.lang.IllegalArgumentException: bound must be greater than origin']);
  assert.equal(compileError(main('        Random rnd = new Random(42);'))?.javac, 'cannot find symbol');
});

// ── ADR-024：Arrays.asList（配列のビュー）と Arrays.deepToString ──

test('ADR-024 例 1：Arrays.asList(配列) はビュー。どちらから書き換えても両方に見え、リストを並べ替えると配列も並ぶ', () => {
  const src = 'import java.util.*;\n' + main([
    '        String[] names = {"b", "a", "c"};',
    '        List<String> view = Arrays.asList(names);',
    '        view.set(0, "z");',
    '        names[1] = "y";',
    '        System.out.println(view + " " + Arrays.toString(names));',
    '        Collections.sort(view);',
    '        System.out.println(Arrays.toString(names));',
  ].join('\n'));
  assert.deepEqual(output(src), ['[z, y, c] [z, y, c]', '[c, y, z]']);
});

test('ADR-024 例 2：大きさは変えられない（add・clear は UnsupportedOperationException）。new ArrayList<>(Arrays.asList(…)) は add できる', () => {
  const src = 'import java.util.*;\n' + main([
    '        List<Integer> xs = Arrays.asList(3, 1, 2);',
    '        try { xs.add(4); } catch (UnsupportedOperationException e) { System.out.println(e); }',
    '        try { xs.clear(); } catch (UnsupportedOperationException e) { System.out.println(e); }',
    '        xs.set(0, 9);',
    '        List<Integer> copy = new ArrayList<>(Arrays.asList(5, 6));',
    '        copy.add(7);',
    '        System.out.println(xs + " " + copy);',
  ].join('\n'));
  assert.deepEqual(output(src), ['java.lang.UnsupportedOperationException', 'java.lang.UnsupportedOperationException', '[9, 1, 2] [5, 6, 7]']);
});

test('ADR-024 例 3：メモリのビューで、Arrays.asList の箱は使っている配列の箱への矢印 1 本（names と同じ配列）', () => {
  const s = stops('import java.util.*;\n' + main('        String[] names = {"b", "a", "c"};\n        List<String> view = Arrays.asList(names);\n        view.set(0, "z");'));
  const vars = s.at(-1).vars;
  assert.equal(javaValueModel.kind(vars.view), 'object');
  assert.equal(javaValueModel.label(vars.view), 'Arrays.asList');
  const [[field, target]] = javaValueModel.entries(vars.view);
  assert.equal(field, 'a');
  assert.equal(target, vars.names);   // 同じ写しの中では同じ物（同じ箱を指す）
  assert.equal(javaValueModel.literal(target[0]), '"z"');
});

test('ADR-024 例 4：Arrays.deepToString は入れ子の配列を何段でも書く。null は null、配列でない要素は toString と同じ', () => {
  const src = 'import java.util.*;\n' + main([
    '        int[][] grid = {{1, 2}, {3, 4}};',
    '        System.out.println(Arrays.deepToString(grid));',
    '        Object[] deep = {1, new int[]{2, 3}, new String[]{"x"}, null};',
    '        System.out.println(Arrays.deepToString(deep));',
  ].join('\n'));
  assert.deepEqual(output(src), ['[[1, 2], [3, 4]]', '[1, [2, 3], [x], null]']);
});

// ── ADR-005 追記：new Scanner("1 2")（文字列から読む） ──

test('ADR-005 追記 例 1・2：文字列の Scanner はその文字列だけを、Scanner ごとの位置で読む。入力欄の Scanner とは別に読み進める', () => {
  const src = 'import java.util.*;\n' + main([
    '        Scanner a = new Scanner("1 2\\nhello world\\n3.5");',
    '        int x = a.nextInt();',
    '        int y = a.nextInt();',
    '        a.nextLine();',
    '        String line = a.nextLine();',
    '        double d = a.nextDouble();',
    '        System.out.println(x + " " + y + " [" + line + "] " + d + " " + a.hasNext());',
    '        Scanner b = new Scanner("10 20 30");',
    '        int sum = 0;',
    '        while (b.hasNextInt()) sum += b.nextInt();',
    '        Scanner in = new Scanner(System.in);',
    '        System.out.println(sum + " " + in.nextInt());',
  ].join('\n'));
  const dbg = new JavaDebugger(src, { stdin: '7\n' });
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['1 2 [hello world] 3.5 false', '60 7']);
});

test('ADR-005 追記 例 3：メモリのビューで、文字列の Scanner も Scanner の 1 語', () => {
  const s = stops('import java.util.*;\n' + main('        Scanner b = new Scanner("10 20");\n        int x = b.nextInt();'));
  const vars = s.find(x => x.vars.x !== undefined).vars;
  assert.equal(javaValueModel.literal(vars.b), 'Scanner');
});

test('ADR-005 追記 例 4：new Scanner()・new Scanner(5) は javac と同じコンパイルエラー', () => {
  assert.equal(compileError('import java.util.*;\n' + main('        Scanner sc = new Scanner();'))?.javac, 'no suitable constructor found for Scanner(no arguments)');
  assert.equal(compileError('import java.util.*;\n' + main('        Scanner sc = new Scanner(5);'))?.javac, 'no suitable constructor found for Scanner(int)');
});

// ── ADR-011 追記：flatMap ──

test('ADR-011 追記 例 1：flatMap で入れ子のリストを平らにする。空の List.of() を混ぜた List.of(…) も List<List<Integer>> に入る', () => {
  const src = 'import java.util.*;\nimport java.util.stream.*;\n' + main([
    '        List<List<Integer>> nested = List.of(List.of(1, 2), List.of(3), List.of());',
    '        System.out.println(nested.stream().flatMap(xs -> xs.stream()).collect(Collectors.toList()));',
    '        System.out.println(Stream.of(List.of(1, 2), List.of(3)).flatMap(List::stream).mapToInt(Integer::intValue).sum());',
    '        System.out.println(IntStream.range(1, 3).flatMap(i -> IntStream.range(0, i)).boxed().toList());',
  ].join('\n'));
  assert.deepEqual(output(src), ['[1, 2, 3]', '6', '[0, 0, 1]']);
});

test('ADR-011 追記 例 2：flatMap は外の要素 1 つごとに、中の要素を流し終えてから次へ進む（本物と同じ順）。ラムダ式の呼び出しごとに「人」のステップが止まる', () => {
  const src = 'import java.util.*;\nimport java.util.stream.*;\n' + main([
    '        Stream.of(1, 2)',
    '            .flatMap(x -> Stream.of(x, x * 10))',
    '            .filter(y -> y > 1)',
    '            .forEach(y -> System.out.println("got " + y));',
  ].join('\n'));
  assert.deepEqual(output(src), ['got 10', 'got 2', 'got 20']);
  // flatMap のラムダ式（6 行目）→ 中の要素ごとに filter（7 行目。1 は落ちる）→ 通れば forEach（8 行目）→ 次の外の要素（6 行目）…
  // （続けて同じ行に止まるのは 1 つにまとめる）
  const lines = stops(src).map(x => x.line).filter(l => l >= 6 && l <= 8);
  assert.deepEqual(lines.filter((l, i) => l !== lines[i - 1]), [6, 7, 8, 6, 7, 8, 7, 8]);
});

test('ADR-011 追記 例 3：flatMap のラムダ式がストリームでない値を返すと、javac と同じコンパイルエラー', () => {
  const e = compileError('import java.util.stream.*;\n' + main('        System.out.println(Stream.of(1, 2).flatMap(x -> x + 1).toList());'));
  assert.equal(e?.javac, 'incompatible types: cannot infer type-variable(s) R');
});

// ── ADR-025：総称のインターフェースと、総称クラスの継承 ──

const IFACES = (body) => `import java.util.*;
public class Main {
    interface Box<T> {
        T get();
        default boolean isEmpty() { return get() == null; }
    }
    interface Transformer<A, B> { B apply(A a); }
    static class IntBox implements Box<Integer> {
        int v;
        IntBox(int v) { this.v = v; }
        public Integer get() { return v; }
    }
    static class Holder<T> implements Box<T> {
        T x;
        Holder(T x) { this.x = x; }
        public T get() { return x; }
    }
    static <A, B> List<B> mapAll(List<A> xs, Transformer<A, B> f) {
        List<B> out = new ArrayList<>();
        for (A a : xs) out.add(f.apply(a));
        return out;
    }
    public static void main(String[] args) {
${body}
    }
}
`;
const IFACES_MAIN = [
  '        Box<Integer> b = new IntBox(3);',
  '        int n = b.get() + 1;',
  '        Box<String> h = new Holder<>("hi");',
  '        System.out.println(n + " " + h.get().length() + " " + h.isEmpty());',
  '        Transformer<String, Integer> len = s -> s.length();',
  '        System.out.println(len.apply("abc"));',
  '        System.out.println(mapAll(List.of("a", "bb"), len));',
  '        Box<String> lam = () -> "x";',
  '        System.out.println(lam.get() + " " + lam.isEmpty());',
].join('\n');

test('ADR-025 例 1：総称のインターフェースを決まった型（Box<Integer>）・型パラメータ（Box<T>）で実装し、ラムダ式でも作れる。default メソッドも動く', () => {
  assert.deepEqual(output(IFACES(IFACES_MAIN)), ['4 2 false', '3', '[1, 2]', 'x false']);
  // 総称クラスの継承（★1 案 a）：親の T は子の型引数（Integer）で置き換わる
  const sub = `public class Main {
    static class Shape<T> {
        T size;
        Shape(T size) { this.size = size; }
        T getSize() { return size; }
    }
    static class Square extends Shape<Integer> {
        Square(int s) { super(s); }
        int area() { return getSize() * getSize(); }
    }
    public static void main(String[] args) {
        Square q = new Square(4);
        System.out.println(q.area() + " " + (q.getSize() + 1));
    }
}
`;
  assert.deepEqual(output(sub), ['16 5']);
});

test('ADR-025 例 2：見せ方は ADR-015 と同じ。変数は宣言した型、値の箱は作ったクラス、get のフレームの this は作ったクラス', async () => {
  const src = IFACES(IFACES_MAIN);
  const mainVars = await frameView(src, 'main');
  assert.equal(mainVars.b, 'Box<Integer> b');
  assert.equal(mainVars.h, 'Box<String> h');
  assert.equal(mainVars.len, 'Transformer<String,Integer> len');
  const vars = new JavaDebugger(src).trace.filter(e => e.callStack.at(-1)?.name === 'main').at(-1).frameEnvs.at(-1);
  assert.equal(javaValueModel.label(vars.b), 'IntBox');
  assert.equal(javaValueModel.label(vars.h), 'Holder<String>');
  assert.equal(vars.len.name, 's -> s.length()');
  const g = await frameView(src, 'get');
  assert.match(g.this, /^(IntBox|Holder<String>) this$/);
});

test('ADR-025 例 3：型引数と合わない実装・値・引数は、javac と同じコンパイルエラー', () => {
  const wrongImpl = IFACES('').replace('public Integer get() { return v; }', 'public String get() { return "" + v; }');
  assert.equal(compileError(wrongImpl)?.javac, 'IntBox is not abstract and does not override abstract method get() in Box');
  assert.equal(compileError(IFACES('        Box<Integer> b = new Holder<>("x");'))?.javac, 'incompatible types: cannot infer type arguments for Holder<>');
  assert.equal(compileError(IFACES('        Transformer<String, Integer> len = s -> s.length();\n        len.apply(3);'))?.javac, 'method apply in interface Transformer<A,B> cannot be applied to given types;');
});

// ── ADR-026：ワイルドカードの型引数 ──

const WILD = (body) => `import java.util.*;
public class Main {
    static double sum(List<? extends Number> xs) {
        double s = 0;
        for (Number x : xs) s += x.doubleValue();
        return s;
    }
    static void printAll(List<?> xs) {
        for (Object x : xs) System.out.print(x + " ");
        System.out.println(xs.size());
    }
    static void addOnes(List<? super Integer> out, int n) {
        for (int i = 0; i < n; i++) out.add(1);
    }
    static <T extends Comparable<? super T>> T maxOf(List<? extends T> xs) {
        T best = xs.get(0);
        for (T x : xs) if (x.compareTo(best) > 0) best = x;
        return best;
    }
    public static void main(String[] args) {
${body}
    }
}
`;

test('ADR-026 例 1：? extends・?・? super・Comparable<? super T> が動き、変数の型は書いたとおり（List<? extends Number> xs）見せる', async () => {
  const src = WILD([
    '        System.out.println(sum(List.of(1, 2, 3)) + " " + sum(List.of(1.5, 2.5)));',
    '        printAll(List.of("x", "y"));',
    '        List<Number> nums = new ArrayList<>();',
    '        addOnes(nums, 2);',
    '        System.out.println(nums);',
    '        System.out.println(maxOf(List.of(1, 2, 3)) + " " + maxOf(List.of("b", "c", "a")));',
  ].join('\n'));
  assert.deepEqual(output(src), ['6.0 4.0', 'x y 2', '[1, 1]', '3 c']);
  assert.equal((await frameView(src, 'sum')).xs, 'List<? extends Number> xs');
  assert.equal((await frameView(src, 'printAll')).xs, 'List<?> xs');
  assert.equal((await frameView(src, 'addOnes')).out, 'List<? super Integer> out');
});

test('ADR-026 例 2：? extends から読んだ値は上限の型、? と ? super は Object。? extends・? には null のほかは足せない。? super Integer には Integer を足せる', () => {
  assert.deepEqual(output(WILD([
    '        List<? extends Number> ro = List.of(1, 2);',
    '        Number n = ro.get(0);',
    '        List<?> any = new ArrayList<>(List.of("a"));',
    '        Object o = any.get(0);',
    '        any.add(null);',
    '        List<? super Integer> sink = new ArrayList<Number>();',
    '        sink.add(5);',
    '        Object s = sink.get(0);',
    '        System.out.println(n + " " + o + " " + any + " " + s);',
  ].join('\n'))), ['1 a [a, null] 5']);
  const javac = (body) => compileError(WILD(body))?.javac;
  assert.equal(javac('        List<? extends Number> xs = new ArrayList<Integer>();\n        xs.add(1);'), 'no suitable method found for add(int)');
  assert.equal(javac('        List<?> xs = new ArrayList<String>();\n        xs.add("a");'), 'no suitable method found for add(String)');
  assert.equal(javac('        List<? extends Number> xs = List.of(1);\n        Integer v = xs.get(0);'), 'incompatible types: CAP#1 cannot be converted to Integer');
  assert.equal(javac('        List<? super Integer> xs = new ArrayList<Number>();\n        Integer v = xs.get(0);'), 'incompatible types: CAP#1 cannot be converted to Integer');
  assert.equal(javac('        List<? super Integer> xs = new ArrayList<Number>();\n        xs.add(1.5);'), 'no suitable method found for add(double)');
});

test('ADR-026 例 3：List<Number> に ArrayList<Integer> は入らない。javac と同じ文面で、日本語の説明はワイルドカードを勧める', async () => {
  const { localizeJavaError } = await import('../src/lang/java.js');
  const e = compileError(WILD('        List<Number> xs = new ArrayList<Integer>();'));
  assert.equal(e.javac, 'incompatible types: ArrayList<Integer> cannot be converted to List<Number>');
  assert.match(e.message, /ArrayList<Integer> は List<Number> に入れられません（型引数が違う総称の型は、親子の関係になりません）。読むだけなら List<\? extends Number> と書きます/);
  assert.match(localizeJavaError(e.message, 'en'), /incompatible types: ArrayList<Integer> cannot be converted to List<Number>$/);
});

// ── ADR-023 スレッド（段階 1） ──

const threadMain = (body, extra = '') => `public class Main {\n${extra}    public static void main(String[] args) throws InterruptedException {\n${body}\n    }\n}\n`;

test('ADR-023 例 1：start() では切り替えず、main が join で止まったら、待っていたスレッドが start() した順に動く', () => {
  const src = threadMain([
    '        Thread a = new Thread(() -> System.out.println("A"));',
    '        Thread b = new Thread(() -> System.out.println("B"));',
    '        a.start(); b.start();',
    '        System.out.println("main waits");',
    '        a.join(); b.join();',
    '        System.out.println("done");',
  ].join('\n'));
  assert.deepEqual(output(src), ['main waits', 'A', 'B', 'done']);
});

test('ADR-023 例 2：スレッドは本物の名前で並び、止まっているスレッドには getState() の名前と待っているものを出す。止まっているスレッドの変数も描く', () => {
  const src = threadMain([
    '        Thread a = new Thread(() -> {',
    '            try { Thread.sleep(100); } catch (InterruptedException e) { }',
    '        });',
    '        Thread b = new Thread(() -> { synchronized (LOCK) { n = 1; } });',
    '        synchronized (LOCK) {',
    '            a.start();',
    '            b.start();',
    '            int x = 5;',
    '            a.join();',
    '        }',
    '        b.join();',
  ].join('\n'), '    static final Object LOCK = new Object();\n    static int n = 0;\n');
  const { trace } = new JavaDebugger(src);
  const waits = new Set();
  for (const e of trace) for (const f of e.flows ?? []) if (f.wait) waits.add(`${f.name}: ${f.wait.replace(/@[0-9a-f]+/, '@…')}`);
  assert.deepEqual([...waits].sort(), [
    'Thread-0: TIMED_WAITING (sleep 100 ms)',
    'Thread-1: BLOCKED (lock Object@… held by main)',
    'main: WAITING (join Thread-0)',
    'main: WAITING (join Thread-1)',
  ]);
  assert.deepEqual([...new Set(trace.flatMap(e => (e.flows ?? []).map(f => f.name)))], ['main', 'Thread-0', 'Thread-1']);
  // 止まっている main の変数（x）も、ほかのスレッドが動いている間に描く（flowFrames。流れの番号 1 が main）
  const ev = trace.find(e => e.flow !== 1 && e.flowFrames?.[1]?.some(fr => fr && 'x' in fr));
  assert.ok(ev, '止まっている main の変数の写しがない');
  // メモリのビューの箱の見出しは、型の名前にスレッドの名前を添える
  assert.equal(javaValueModel.label(trace.findLast(e => e.frameEnvs?.at(-1)?.a).frameEnvs.at(-1).a), 'Thread[Thread-0]');
});

test('ADR-023 例 3：count++（同期なし）と inc()（synchronized）はどちらも 6。count には競合の候補の印が付き、safe には付かない', () => {
  const src = threadMain([
    '        Runnable task = () -> {',
    '            for (int i = 0; i < 3; i++) {',
    '                count++;',
    '                inc();',
    '            }',
    '        };',
    '        Thread t1 = new Thread(task);',
    '        Thread t2 = new Thread(task);',
    '        t1.start(); t2.start();',
    '        t1.join(); t2.join();',
    '        System.out.println(count + " " + safe);',
  ].join('\n'), '    static int count = 0;\n    static int safe = 0;\n    static synchronized void inc() { safe++; }\n');
  const dbg = new JavaDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['6 6']);
  const races = dbg.trace.flatMap(e => e.races ?? []);
  assert.deepEqual(races.map(r => r.name), ['Main.count']);
  // ぶつかった 2 つの行（どちらも count++ の行）と、別々のスレッド
  assert.equal(races[0].line, 8);
  assert.equal(races[0].prev.line, 8);
  assert.notEqual(races[0].flow, races[0].prev.flow);
});

test('ADR-023 例 4：スレッドの中の捕まえない例外は、本物と同じ 1 行を出し、そのスレッドだけが終わる', () => {
  const src = threadMain([
    '        Thread t = new Thread(() -> { throw new RuntimeException("boom"); });',
    '        t.start();',
    '        t.join();',
    '        System.out.println("main goes on");',
  ].join('\n'));
  assert.deepEqual(output(src), ['Exception in thread "Thread-0" java.lang.RuntimeException: boom', 'main goes on']);
});

test('ADR-023 例 5：2 つの鍵を逆の順で取り合うとデッドロック。どのスレッドが何を待っているかを書いて終える', () => {
  const src = threadMain([
    '        Thread t0 = new Thread(() -> {',
    '            synchronized (A) {',
    '                try { Thread.sleep(10); } catch (InterruptedException e) { }',
    '                synchronized (B) { System.out.println("t0"); }',
    '            }',
    '        });',
    '        Thread t1 = new Thread(() -> {',
    '            synchronized (B) {',
    '                try { Thread.sleep(10); } catch (InterruptedException e) { }',
    '                synchronized (A) { System.out.println("t1"); }',
    '            }',
    '        });',
    '        t0.start(); t1.start();',
  ].join('\n'), '    static final Object A = new Object(), B = new Object();\n');
  const e = compileError(src);
  assert.ok(e, 'デッドロックで止まらない');
  assert.match(e.message, /どのスレッドも進めません（デッドロック）。Thread-0 は Object@[0-9a-f]+ の鍵、Thread-1 は Object@[0-9a-f]+ の鍵を待っています/);
  assert.match(localizeJavaError(e.message, 'en'), /deadlock: no thread can proceed \(Thread-0 waits for the lock of Object@[0-9a-f]+; Thread-1 waits for the lock of Object@[0-9a-f]+\)/);
});

test('ADR-023 例 6：main が先に終わっても、ほかのスレッドが終わるまで動かしてから終わる', () => {
  const src = threadMain([
    '        new Thread(() -> System.out.println("late")).start();',
    '        System.out.println("main ends");',
  ].join('\n'));
  assert.deepEqual(output(src), ['main ends', 'late']);
});

test('ADR-023 例 7：組み込みのメソッドが呼ぶラムダ式の中では、まだ終わっていないスレッドを待てない（Thread::start は動く）', () => {
  const src = 'import java.util.*;\n' + threadMain([
    '        List<Thread> ts = new ArrayList<>();',
    '        for (int i = 0; i < 2; i++) ts.add(new Thread(() -> System.out.println("t")));',
    '        ts.forEach(Thread::start);',
    '        ts.forEach(t -> { try { t.join(); } catch (InterruptedException e) { } });',
  ].join('\n'));
  const e = compileError(src);
  assert.ok(e);
  assert.match(e.message, /組み込みのメソッド（forEach・ストリームなど）が呼ぶラムダ式の中では、まだスレッドを止められません（for 文で書き直します）/);
  assert.equal(e.line, 7);
  // 待たずに済む join（もう終わったスレッド）は動く
  const ok = 'import java.util.*;\n' + threadMain([
    '        List<Thread> ts = new ArrayList<>();',
    '        for (int i = 0; i < 2; i++) ts.add(new Thread(() -> System.out.println("t")));',
    '        ts.forEach(Thread::start);',
    '        for (Thread t : ts) t.join();',
    '        ts.forEach(t -> { try { t.join(); } catch (InterruptedException e) { } });',
    '        System.out.println("done");',
  ].join('\n'));
  assert.deepEqual(output(ok), ['t', 't', 'done']);
});

// ── ADR-023 スレッド（段階 2。追記の例。★8〜★10 は案 a） ──

const concMain = (body, extra = '') => `import java.util.*;\nimport java.util.concurrent.*;\nimport java.util.concurrent.locks.*;\n${threadMain(body, extra).replace('throws InterruptedException', 'throws Exception')}`;
const waitsOf = (trace) => {
  const ws = new Set();
  for (const e of trace) for (const f of e.flows ?? []) if (f.wait) ws.add(`${f.name}: ${f.wait.replace(/@[0-9a-f]+/g, '@…')}`);
  return [...ws].sort();
};

test('ADR-023 例 8（段階 2 の例 1）：プールのスレッドは pool-1-thread-1 の名前で並び、3 つ目の仕事は先に空いたスレッドが受け取る。仕事のないスレッドの待ちは task queue', () => {
  const src = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(2);',
    '        for (int i = 1; i <= 3; i++) {',
    '            int n = i;',
    '            ex.submit(() -> {',
    '                Thread.sleep(n == 1 ? 50 : 10);',
    '                System.out.println(n + " " + Thread.currentThread().getName());',
    '                return n;',
    '            });',
    '        }',
    '        ex.shutdown();',
  ].join('\n'));
  assert.deepEqual(output(src), ['2 pool-1-thread-2', '3 pool-1-thread-2', '1 pool-1-thread-1']);
  const { trace } = new JavaDebugger(src);
  assert.deepEqual([...new Set(trace.flatMap(e => (e.flows ?? []).map(f => f.name)))], ['main', 'pool-1-thread-1', 'pool-1-thread-2']);
  // shutdown の前に仕事を待つスレッドがある形（仕事を 1 つだけ渡して、get で待つ）
  const idle = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(1);',
    '        Future<Integer> f = ex.submit(() -> 1);',
    '        f.get();',
    '        Thread.sleep(10);',
    '        ex.shutdown();',
  ].join('\n'));
  assert.ok(waitsOf(new JavaDebugger(idle).trace).includes('pool-1-thread-1: WAITING (task queue of pool-1)'));
});

test('ADR-023 例 9（段階 2 の例 2）：まだ終わっていない仕事の get() で main が止まる（待ちは Future of …）。仕事の中の例外は get() で ExecutionException になる', () => {
  const src = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(1);',
    '        Future<Integer> f = ex.submit(() -> {',
    '            Thread.sleep(10);',
    '            if (true) throw new IllegalStateException("bad");',
    '            return 1;',
    '        });',
    '        try {',
    '            f.get();',
    '        } catch (ExecutionException e) {',
    '            System.out.println(e.getMessage() + " / " + e.getCause().getMessage());',
    '        }',
    '        ex.shutdown();',
  ].join('\n'));
  assert.deepEqual(output(src), ['java.lang.IllegalStateException: bad / bad']);
  assert.ok(waitsOf(new JavaDebugger(src).trace).includes('main: WAITING (Future of pool-1-thread-1)'));
});

test('ADR-023 例 10（段階 2 の例 3）：wait() は鍵を手放して止まり（WAITING (wait on …)）、notify() で起きたスレッドは鍵を取り直してから続く（BLOCKED）', () => {
  const src = threadMain([
    '        Thread t = new Thread(() -> {',
    '            synchronized (LOCK) {',
    '                while (!ready) {',
    '                    try { LOCK.wait(); } catch (InterruptedException e) { }',
    '                }',
    '                System.out.println("woke");',
    '            }',
    '        });',
    '        t.start();',
    '        Thread.sleep(10);',
    '        synchronized (LOCK) {',
    '            ready = true;',
    '            LOCK.notify();',
    '            System.out.println("notified");',
    '        }',
    '        t.join();',
  ].join('\n'), '    static final Object LOCK = new Object();\n    static boolean ready = false;\n');
  assert.deepEqual(output(src), ['notified', 'woke']);
  const ws = waitsOf(new JavaDebugger(src).trace);
  assert.ok(ws.includes('Thread-0: WAITING (wait on Object@…)'), ws.join('\n'));
  assert.ok(ws.includes('Thread-0: BLOCKED (lock Object@… held by main)'), ws.join('\n'));
  // 鍵を持たずに notify() は IllegalMonitorStateException（本物と同じ文面）
  assert.deepEqual(output(threadMain('        Object o = new Object();\n        try { o.notify(); } catch (IllegalMonitorStateException e) { System.out.println(e.getMessage()); }')),
    ['current thread is not owner']);
});

test('ADR-023 例 11（段階 2 の例 4）：CountDownLatch の await() の待ちは latch, count = 2。countDown() で数が減り、0 になると待っていたスレッドがみな動く', () => {
  const src = concMain([
    '        CountDownLatch latch = new CountDownLatch(2);',
    '        Thread w = new Thread(() -> {',
    '            try { latch.await(); } catch (InterruptedException e) { }',
    '            System.out.println("go " + latch.getCount());',
    '        });',
    '        w.start();',
    '        Thread.sleep(10);',
    '        latch.countDown();',
    '        Thread.sleep(10);',
    '        latch.countDown();',
    '        w.join();',
  ].join('\n'));
  assert.deepEqual(output(src), ['go 0']);
  const ws = waitsOf(new JavaDebugger(src).trace);
  assert.ok(ws.includes('Thread-0: WAITING (latch, count = 2)'), ws.join('\n'));
  assert.ok(ws.includes('Thread-0: WAITING (latch, count = 1)'), ws.join('\n'));
});

test('ADR-023 例 12（段階 2 の例 5）：ConcurrentHashMap・ReentrantLock・CountDownLatch・Future.get を通した読み書きには競合の候補の印が付かない。HashMap を同期なしで書くと付く', () => {
  const safe = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(2);',
    '        List<Future<?>> fs = new ArrayList<>();',
    '        for (int i = 0; i < 4; i++) {',
    '            int n = i;',
    '            fs.add(ex.submit(() -> {',
    '                counts.merge(n % 2, 1, Integer::sum);',
    '                lock.lock();',
    '                try { total += n; } finally { lock.unlock(); }',
    '                done.countDown();',
    '            }));',
    '        }',
    '        done.await();',
    '        for (Future<?> f : fs) f.get();',
    '        System.out.println(counts + " " + total);',
    '        ex.shutdown();',
  ].join('\n'), '    static Map<Integer, Integer> counts = new ConcurrentHashMap<>();\n    static final Lock lock = new ReentrantLock();\n    static int total = 0;\n    static final CountDownLatch done = new CountDownLatch(4);\n');
  const d1 = new JavaDebugger(safe);
  assert.deepEqual(joinConsoleLines(d1.consoleLogs).map(l => l.text), ['{0=2, 1=2} 6']);
  assert.deepEqual(d1.trace.flatMap(e => e.races ?? []).map(r => r.name), []);
  const racy = concMain([
    '        Thread a = new Thread(() -> map.put("a", 1));',
    '        Thread b = new Thread(() -> map.put("b", 2));',
    '        a.start(); b.start();',
    '        a.join(); b.join();',
  ].join('\n'), '    static Map<String, Integer> map = new HashMap<>();\n');
  const races = new JavaDebugger(racy).trace.flatMap(e => e.races ?? []);
  assert.deepEqual(races.map(r => r.name), ['Main.map']);
});

test('ADR-023 例 13（★8 案 a）：shutdown() を忘れて、プールのスレッドが仕事を待つだけになったら、本物は終わらないことを書いてエラーで止める', () => {
  const src = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(2);',
    '        ex.submit(() -> System.out.println("task"));',
    '        System.out.println("main ends");',
  ].join('\n'));
  const e = compileError(src);
  assert.ok(e, 'shutdown を忘れたのに止まらない');
  assert.match(e.message, /プール pool-1 の shutdown\(\) を呼んでいないので、本物のプログラムはここで終わらず、プールのスレッドが仕事を待ち続けます/);
  assert.match(localizeJavaError(e.message, 'en'), /the program does not terminate: pool-1 was not shut down/);
  // shutdown() を呼べば終わる
  assert.deepEqual(output(src.replace('System.out.println("main ends");', 'System.out.println("main ends");\n        ex.shutdown();')), ['main ends', 'task']);
});

test('ADR-023 例 14（★9 案 a）：notifyAll() で起きたスレッドは、待ち始めた順に鍵を取って動く', () => {
  const src = threadMain([
    '        Thread[] ts = new Thread[4];',
    '        for (int i = 0; i < 4; i++) {',
    '            String n = "w" + i;',
    '            ts[i] = new Thread(() -> {',
    '                synchronized (LOCK) {',
    '                    while (!go) { try { LOCK.wait(); } catch (InterruptedException e) { } }',
    '                    System.out.println(n);',
    '                }',
    '            });',
    '            ts[i].start();',
    '            Thread.sleep(10);',
    '        }',
    '        synchronized (LOCK) { go = true; LOCK.notifyAll(); }',
    '        for (Thread t : ts) t.join();',
  ].join('\n'), '    static final Object LOCK = new Object();\n    static boolean go = false;\n');
  assert.deepEqual(output(src), ['w0', 'w1', 'w2', 'w3']);
});

test('ADR-023 例 15：submit のラムダ式は、本体が値を返せば Callable（中で検査例外を投げてよい）、返さなければ Runnable（投げられない）。javac と同じ', () => {
  const ok = concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(1);',
    '        Future<Integer> f = ex.submit(() -> { Thread.sleep(10); return 7; });',
    '        System.out.println(f.get());',
    '        ex.shutdown();',
  ].join('\n'));
  assert.deepEqual(output(ok), ['7']);
  const bad = compileError(concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(1);',
    '        ex.submit(() -> Thread.sleep(10));',
    '        ex.shutdown();',
  ].join('\n')));
  assert.equal(bad.javac, 'unreported exception InterruptedException; must be caught or declared to be thrown');
  // Runnable のラムダ式の本体は、外側のメソッドの throws に関係なく、検査例外を投げられない（段階 1 からの誤りを直した）
  const bad2 = compileError(threadMain('        new Thread(() -> Thread.sleep(10)).start();'));
  assert.equal(bad2.javac, 'unreported exception InterruptedException; must be caught or declared to be thrown');
});

// ── ADR-023 追記（インタープリター単体 0.1.3 のスレッド） ──

const DEADLOCK = threadMain([
  '        Thread t = new Thread(() -> {',
  '            synchronized (B) {',
  '                try { Thread.sleep(100); } catch (InterruptedException e) { }',
  '                synchronized (A) { System.out.println("t"); }',
  '            }',
  '        });',
  '        t.start();',
  '        synchronized (A) {',
  '            Thread.sleep(50);',
  '            synchronized (B) { System.out.println("main"); }',
  '        }',
  '        t.join();',
].join('\n'), '    static final Object A = new Object();\n    static final Object B = new Object();\n');

test('ADR-023 追記（ライブラリ）例 1：デッドロックは runtime-error・Deadlock。英語の文面は画面の英語表示と同じ、位置は最後に動いていた所', () => {
  const r = javai.run(DEADLOCK);
  assert.equal(r.status, 'runtime-error');
  assert.equal(r.error.type, 'Deadlock');
  assert.match(r.error.message, /^deadlock: no thread can proceed \(main waits for the lock of Object@[0-9a-f]+; Thread-0 waits for the lock of Object@[0-9a-f]+\)$/);
  assert.equal(r.error.line, 8);   // Thread-0 が A を待つ synchronized (A)
  assert.match(javai.run(DEADLOCK, { lang: 'ja' }).error.message, /^どのスレッドも進めません（デッドロック）。main は Object@/);
});

test('ADR-023 追記（ライブラリ）例 2：shutdown() を忘れたプールは runtime-error・PoolNotShutdown。位置はプールを作った所', () => {
  const r = javai.run(concMain([
    '        ExecutorService ex = Executors.newFixedThreadPool(2);',
    '        Future<Integer> f = ex.submit(() -> 1 + 2);',
    '        System.out.println(f.get());',
  ].join('\n')));
  assert.equal(r.status, 'runtime-error');
  assert.deepEqual(r.output, ['3']);
  assert.deepEqual({ ...r.error, column: undefined }, { type: 'PoolNotShutdown', message: 'the program does not terminate: pool-1 was not shut down', line: 6, column: undefined });
});

test('ADR-023 追記（ライブラリ）例 3：ほかのスレッドの例外は実行を止めない（ok）。その 1 行は stderr に入り、output は標準出力だけ', () => {
  const r = javai.run(threadMain([
    '        Thread t = new Thread(() -> {',
    '            int[] a = new int[2];',
    '            a[5] = 1;',
    '        });',
    '        t.start();',
    '        t.join();',
    '        System.out.println("after");',
  ].join('\n')));
  assert.equal(r.status, 'ok');
  assert.equal(r.error, null);
  assert.deepEqual(r.output, ['after']);
  assert.deepEqual(r.stderr, ['Exception in thread "Thread-0" java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 2']);
  assert.deepEqual(r.consoleLogs.map(l => l.level), ['error', 'log']);
});

const RACE = threadMain([
  '        Thread a = new Thread(() -> { for (int i = 0; i < 3; i++) { inc(); unsafe++; } });',
  '        Thread b = new Thread(() -> { for (int i = 0; i < 3; i++) { inc(); unsafe++; } });',
  '        a.start();',
  '        b.start();',
  '        a.join();',
  '        b.join();',
  '        System.out.println(safe);',
].join('\n'), '    static int safe = 0;\n    static int unsafe = 0;\n    static synchronized void inc() { safe++; }\n');

test('ADR-023 追記（ライブラリ）例 4：流れ（flows）と競合の候補（races）を Go と同じ形で書く。スレッドのないプログラムには付かない', () => {
  const r = javai.run(RACE);
  assert.deepEqual(r.output, ['6']);
  assert.equal(r.races.length, 1);
  const [x] = r.races;
  assert.deepEqual({ ...x, atIndex: undefined }, {
    variable: 'Main.unsafe', write: false, loc: { line: 7, column: 76 }, flow: 3,
    prev: { write: true, loc: { line: 6, column: 76 }, flow: 2 }, atIndex: undefined,
  });
  assert.ok(r.trace[x.atIndex].races?.length > 0, 'atIndex は候補を見つけたイベント');
  const t = javai.traceToJSON(r.trace);
  const waiting = t.find(ev => ev.flows?.some(f => f.state === 'waiting'));
  assert.deepEqual(waiting.flows.map(f => [f.id, f.name, f.kind, f.state, f.wait]),
    [[1, 'main', 'main', 'waiting', 'WAITING (join Thread-0)'], [2, 'Thread-0', 'thread', 'running', null], [3, 'Thread-1', 'thread', 'runnable', null]]);
  assert.deepEqual(waiting.flows[0].callStack.map(f => f.name), ['main']);
  assert.equal(waiting.flows[1].callStack, null, '動いているスレッドのコールスタックはイベントの callStack');
  assert.deepEqual(waiting.flows[2].createdAt, { line: 9, column: 9 });
  assert.ok(t.some(ev => ev.races), 'イベントの races');
  assert.ok(javai.traceToJSON(r.trace, { flows: false }).every(ev => !('flows' in ev) && (ev.flow === undefined || ev.flow >= 1)));
  assert.ok(javai.traceToJSON(javai.run(main('        System.out.println(1);')).trace).every(ev => !('flow' in ev) && !('flows' in ev)));
  assert.deepEqual(javai.run(main('        System.out.println(1);')).races, []);
});

test('ADR-023 追記（ライブラリ）例 5：プール・Future・CountDownLatch・ReentrantLock・Thread の値の repr は落ちず、本物の toString() の形', () => {
  const r = javai.run(concMain([
    '        Thread a = new Thread(() -> System.out.println("A"));',
    '        a.start();',
    '        a.join();',
    '        ExecutorService ex = Executors.newFixedThreadPool(1);',
    '        ExecutorService one = Executors.newSingleThreadExecutor();',
    '        Future<Integer> f = ex.submit(() -> 7);',
    '        System.out.println(f.get());',
    '        CountDownLatch l = new CountDownLatch(2);',
    '        l.countDown();',
    '        ReentrantLock lock = new ReentrantLock();',
    '        lock.lock();',
    '        System.out.println(lock.isLocked());',
    '        lock.unlock();',
    '        ex.shutdown();',
    '        one.shutdown();',
  ].join('\n')));
  assert.equal(r.status, 'ok', JSON.stringify(r.error));
  const at = (line) => r.trace.find(ev => ev.callStack.length === 1 && ev.loc.line === line && ev.env[0]?.lock).env[0];
  const v = at(17);   // lock.isLocked() の行（鍵を持っている）
  const expected = {
    a: 'Thread[#?,Thread-0,5,main]',
    ex: 'java.util.concurrent.ThreadPoolExecutor@?[Running, pool size = 1, active threads = 0, queued tasks = 0, completed tasks = 1]',
    one: 'java.util.concurrent.Executors$AutoShutdownDelegatedExecutorService@?',
    f: 'java.util.concurrent.FutureTask@?[Completed normally]',
    l: 'java.util.concurrent.CountDownLatch@?[Count = 1]',
    lock: 'java.util.concurrent.locks.ReentrantLock@?[Locked by thread main]',
  };
  for (const [k, s] of Object.entries(expected)) {
    assert.equal(javai.repr(v[k], r), s, k);
    assert.equal(javai.repr(v[k]), s, `${k}（result なし）`);
  }
  assert.equal(javai.repr(at(16).lock, r), 'java.util.concurrent.locks.ReentrantLock@?[Unlocked]', 'lock() の前の写し');
});

test('ADR-023 追記（ライブラリ）例 6：main が捕まえられなかった例外で終わっても、ほかのスレッドが終わるまで動かしてから、main の例外で終える（本物と同じ）', () => {
  const src = threadMain([
    '        Thread t = new Thread(() -> {',
    '            try { Thread.sleep(100); } catch (InterruptedException e) { }',
    '            System.out.println("worker done");',
    '        });',
    '        t.start();',
    '        System.out.println("main start");',
    '        int[] a = new int[2];',
    '        a[2] = 5;',
    '        System.out.println("never");',
  ].join('\n'));
  const r = javai.run(src);
  assert.equal(r.status, 'runtime-error');
  assert.deepEqual(r.output, ['main start', 'worker done']);
  assert.deepEqual(r.stderr, []);
  assert.deepEqual({ type: r.error.type, line: r.error.line }, { type: 'java.lang.ArrayIndexOutOfBoundsException', line: 10 });
  // 画面も同じ：エラーで終わるトレースに、main の例外の後のほかのスレッドの出力が入る
  let e = null;
  try { new JavaDebugger(src); } catch (err) { e = err; }
  assert.ok(e, 'main の例外で終わらない');
  assert.deepEqual(joinConsoleLines(e.partialConsoleLogs).map(l => l.text), ['main start', 'worker done']);
  // ほかのスレッドがないときは、これまでどおりその場で終える
  assert.equal(javai.run(main('        int[] a = new int[2];\n        a[2] = 5;')).error.type, 'java.lang.ArrayIndexOutOfBoundsException');
  // main の例外の後にほかのスレッドが進めなくなったら、本物は終わらない：Deadlock で終え、main の例外の 1 行は stderr に書く
  const d = javai.run(concMain([
    '        CountDownLatch done = new CountDownLatch(1);',
    '        new Thread(() -> { try { done.await(); } catch (InterruptedException e) { } }).start();',
    '        Object o = null;',
    '        o.toString();',
    '        done.countDown();',
  ].join('\n')));
  assert.equal(d.error.type, 'Deadlock');
  assert.equal(d.stderr.length, 1);
  assert.match(d.stderr[0], /^Exception in thread "main" java\.lang\.NullPointerException/);
});

// ── ADR-027 ラベルつきの break・continue ──

const SEARCH = main([
  '        int[][] g = { {1, 2}, {3, 4} };',
  '        int found = -1;',
  '        search:',
  '        for (int r = 0; r < 2; r++) {',
  '            for (int c = 0; c < 2; c++) {',
  '                if (g[r][c] == 2) {',
  '                    found = r * 10 + c;',
  '                    break search;',
  '                }',
  '            }',
  '        }',
  '        System.out.println(found);',
].join('\n'));

test('ADR-027 例 1：break search; は外側のループまで一度に抜け、「人」のステップは代入の次にループの後の文で止まる', () => {
  assert.deepEqual(output(SEARCH), ['1']);
  const lines = stops(SEARCH).map(s => s.line);
  assert.deepEqual(lines.slice(-2), [9, 14], '代入（9 行目）の次は、ループの後の println（14 行目）');
  // 新しいノード型は足さない（ラベルはトレースに出ない。画面のビューはそのまま）
  const types = new Set(new JavaDebugger(SEARCH).trace.map(e => e.nodeType));
  assert.ok(!types.has('LabeledStatement'));
});

test('ADR-027 例 2：continue rows; は外側のループの次の回へ進み、外側の for の更新（i++）は実行する', () => {
  const src = main([
    '        int pairs = 0;',
    '        rows:',
    '        for (int i = 0; i < 4; i++) {',
    '            for (int j = 0; j < 4; j++) {',
    '                if (j > i) continue rows;',
    '                pairs++;',
    '            }',
    '        }',
    '        System.out.println(pairs);',
  ].join('\n'));
  assert.deepEqual(output(src), ['10']);
});

test('ADR-027 例 3：ループでない文（ブロック・if）のラベルへの break は、その文の後へ抜ける。switch の中から外のループへ抜けられる', () => {
  const src = main([
    '        int x;',
    '        block:',
    '        {',
    '            x = 1;',
    '            if (x == 1) break block;',
    '            x = 2;',
    '        }',
    '        String log = "";',
    '        scan:',
    '        for (char ch : "ab#c!d".toCharArray()) {',
    '            switch (ch) {',
    '                case \'#\': continue scan;',
    '                case \'!\': break scan;',
    '                default: log += ch;',
    '            }',
    '        }',
    '        System.out.println(x + " " + log);',
  ].join('\n'));
  assert.deepEqual(output(src), ['1 abc']);
});

test('ADR-027 例 4：ラベルの誤りは javac と同じ文面のコンパイルエラー（ないラベル・ループでないラベルへの continue・同じ名前の入れ子・ラムダ式の中から外のラベル）', () => {
  const cases = [
    ['        for (int i = 0; i < 3; i++) {\n            if (i == 1) break outer;\n        }', 'undefined label: outer'],
    ['        block:\n        {\n            continue block;\n        }', 'not a loop label: block'],
    ['        a: b: for (int i = 0; i < 3; i++) {\n            continue a;\n        }', 'not a loop label: a'],
    ['        outer:\n        for (int i = 0; i < 3; i++) {\n            outer:\n            while (i > 5) { }\n        }', 'label outer already in use'],
    ['        outer:\n        for (int i = 0; i < 3; i++) {\n            Runnable r = () -> { while (true) { break outer; } };\n        }', 'undefined label: outer'],
  ];
  for (const [body, javac] of cases) {
    const e = compileError(main(body));
    assert.ok(e, body);
    assert.equal(e.javac, javac, body);
  }
});

// ── ADR-028 匿名クラス ──

const GREETER = [
  'import java.util.*;',
  '',
  'public class Main {',
  '    interface Greeter { String greet(String name); }',
  '',
  '    public static void main(String[] args) {',
  '        String mark = "!";',
  '        Greeter g = new Greeter() {',
  '            int count = 0;',
  '            public String greet(String name) {',
  '                count++;',
  '                return "Hello, " + name + mark;',
  '            }',
  '        };',
  '        System.out.println(g.greet("Aoi"));',
  '        List<String> words = new ArrayList<>(List.of("ccc", "a", "bb"));',
  '        words.sort(new Comparator<String>() {',
  '            public int compare(String a, String b) { return a.length() - b.length(); }',
  '        });',
  '        System.out.println(words);',
  '    }',
  '}',
].join('\n');

test('ADR-028 例 1：匿名クラスの物の見出しは Main$1 (Greeter)。中身は自分のフィールドだけ（外側の変数の写し・外側の物は出ない）', () => {
  assert.deepEqual(output(GREETER), ['Hello, Aoi!', '[a, bb, ccc]']);
  const g = stops(GREETER).at(-1).vars.g;
  assert.equal(g.jtype, 'Main$1 (Greeter)');
  assert.deepEqual(Object.keys(g.fields), ['count']);
  assert.deepEqual(Object.keys(g).filter(k => k.startsWith('__inner')), [], '外側のことは列挙されない');
});

test('ADR-028 例 2：メソッドの呼び出しは greet・compare の名前で出て、外側から持ってきた変数は、使うメソッドにだけローカル変数として出る', () => {
  const d = new JavaDebugger(GREETER);
  const frames = new Map();
  for (const e of d.trace) if (e.callStack.length > 1) frames.set(e.callStack.at(-1).name, Object.keys(e.frameEnvs.at(-1)));
  assert.deepEqual([...frames], [['greet', ['this', 'mark', 'name']], ['compare', ['this', 'a', 'b']]]);
  // 同じ匿名クラスでも、mark を使わないメソッド（toString）には mark は出ない
  const two = new JavaDebugger(main([
    '        String mark = "!";',
    '        Object o = new Object() {',
    '            String shout() { return "a" + mark; }',
    '            public String toString() { String s = shout(); return s; }',
    '        };',
    '        System.out.println(o);',
  ].join('\n')));
  const names = (fn) => Object.keys(two.trace.find(e => e.callStack.at(-1)?.name === fn).frameEnvs.at(-1));
  assert.deepEqual([names('shout'), names('toString').includes('mark')], [['this', 'mark'], false]);
  // 新しいノード型は足さない。new の式の範囲は、本体を含まない
  const n = d.trace.find(e => e.nodeType === 'NewExpression' && e.loc.line === 8);
  assert.equal(n.end.line, 8);
});

test('ADR-028 例 3：「人」のステップは、フィールドの初期化 → 変数への代入の順に止まり、compare は呼ばれるたびに return で止まる', () => {
  const lines = stops(GREETER).map(s => s.line);
  assert.deepEqual(lines.slice(0, 4), [7, 9, 8, 15]);
  assert.ok(lines.filter(l => l === 18).length >= 2);
  assert.deepEqual(lines.slice(-2), [17, 20]);
});

test('ADR-028 例 4：外側の物のフィールドは呼ぶたびに書き換わり、とらえた引数は作ったときの値のまま', () => {
  const src = [
    'import java.util.function.*;',
    'public class Main {',
    '    int base = 10;',
    '    Supplier<Integer> counter(int k) {',
    '        return new Supplier<>() {',
    '            int calls = 0;',
    '            public Integer get() { calls++; base++; return Main.this.base * k + calls; }',
    '        };',
    '    }',
    '    public static void main(String[] args) {',
    '        Main m = new Main();',
    '        Supplier<Integer> a = m.counter(2), b = m.counter(100);',
    '        System.out.println(a.get() + " " + b.get() + " " + a.get() + " " + m.base);',
    '    }',
    '}',
  ].join('\n');
  assert.deepEqual(output(src), ['23 1201 28 13']);
});

test('ADR-028 例 5：匿名クラスの誤りは javac と同じ文面のコンパイルエラー', () => {
  const cases = [
    ['        int n = 0;\n        n++;\n        Runnable r = new Runnable() { public void run() { System.out.println(n); } };', 'local variables referenced from an inner class must be final or effectively final'],
    ['        Runnable r = new Runnable() { void run() { } };', 'run() in <anonymous Main$1> cannot implement run() in Runnable'],
    ['        Runnable r = new Runnable() { };', '<anonymous Main$1> is not abstract and does not override abstract method run() in Runnable'],
  ];
  for (const [body, javac] of cases) {
    const e = compileError(main(body));
    assert.ok(e, body);
    assert.equal(e.javac.split('\n')[0], javac, body);
  }
  // コレクションを継ぐ匿名クラスは、まだ対応していない（そう知らせる）
  assert.match(compileError(`import java.util.*;\n${main('        List<Integer> xs = new ArrayList<>() { public int size() { return 0; } };')}`).message, /まだ対応していません/);
});

// ── ADR-029 @Override・二重定義の検査と getClass() ──

test('ADR-029 例 1：@Override を付けた tostring() は、@Override の行のコンパイルエラー。toString() なら動く', () => {
  const src = (name) => `public class Main {\n    static class Dog {\n        @Override\n        public String ${name}() { return "dog"; }\n    }\n    public static void main(String[] args) {\n        System.out.println(new Dog());\n    }\n}\n`;
  const e = compileError(src('tostring'));
  assert.ok(e);
  assert.equal(e.javac, 'method does not override or implement a method from a supertype');
  assert.match(e.message, /3行目.*@Override が付いていますが、tostring\(\)/);
  assert.deepEqual(output(src('toString')), ['dog']);
});

test('ADR-029 例 2：@Override を付けた equals(Point o) はコンパイルエラー。equals(Object o) なら動く', () => {
  const src = (t) => `public class Main {\n    static class Point {\n        int x;\n        @Override\n        public boolean equals(${t} o) { return true; }\n    }\n    public static void main(String[] args) {\n        System.out.println(new Point().equals(new Point()));\n    }\n}\n`;
  assert.match(compileError(src('Point')).message, /4行目.*equals\(Point\)/);
  assert.deepEqual(output(src('Object')), ['true']);
});

test('ADR-029 例 3：引数の型が同じメソッドを 2 つ書くと、2 つ目の行のコンパイルエラー', () => {
  const e = compileError('public class Main {\n    static int sum(int a, int b) { return a + b; }\n    static double sum(int x, int y) { return x + y; }\n    public static void main(String[] args) { }\n}\n');
  assert.equal(e.javac, 'method sum(int,int) is already defined in class Main');
  assert.match(e.message, /3行目/);
});

test('ADR-029 例 4：getClass() の値は、画面で class Main$Dog の 1 語で見せる（中身は出ない）', () => {
  const src = main([
    '        Animal a = new Animal(), d = new Dog();',
    '        Class<?> c = d.getClass();',
    '        System.out.println(c + " " + d.getClass().getSimpleName() + " " + (a.getClass() == d.getClass()) + " " + (c == new Dog().getClass()));',
  ].join('\n')).replace(/\}\n$/, '    static class Animal { }\n    static class Dog extends Animal { }\n}\n');
  assert.deepEqual(output(src), ['class Main$Dog Dog false true']);
  const c = stops(src).at(-1).vars.c;
  assert.equal(javaValueModel.literal(c), 'class Main$Dog');
  assert.equal(javaValueModel.kind(c), 'other');
  assert.deepEqual(javai.toJSON(c), { type: 'builtin', name: 'Class', class: 'Main$Dog' });
  // 本物の名前を決められない値は、違う名前を出さずに知らせる
  assert.match(compileError(main('        System.out.println(java.util.List.of(1).getClass());')).message, /まだ対応していません/);
});

// ── ADR-030 クラスリテラルと java.util.Objects ──

test('ADR-030 例 1：a.getClass() == Dog.class は true。変数は class Main$Dog と見せる', () => {
  const src = main([
    '        Animal a = new Dog();',
    '        Class<Dog> c = Dog.class;',
    '        System.out.println((a.getClass() == Dog.class) + " " + (a.getClass() == Animal.class));',
  ].join('\n')).replace(/\}\n$/, '    static class Animal { }\n    static class Dog extends Animal { }\n}\n');
  assert.deepEqual(output(src), ['true false']);
  assert.equal(javaValueModel.literal(stops(src).at(-1).vars.c), 'class Main$Dog');
});

test('ADR-030 例 2：Objects.hash(x, name) は本物と同じ 1089', () => {
  const src = `import java.util.Objects;\n${main('        int x = 1;\n        String name = "a";\n        System.out.println(Objects.hash(x, name));')}`;
  assert.deepEqual(output(src), ['1089']);
});

test('ADR-030 例 3：Objects.requireNonNull(null, "name") は NullPointerException: name。説明は渡した値が null だったこと', () => {
  const src = `import java.util.Objects;\n${main('        String s = null;\n        Objects.requireNonNull(s, "name");')}`;
  assert.throws(() => new JavaDebugger(src), /Objects\.requireNonNull に渡した値が null でした。java\.lang\.NullPointerException: name/);
});

// ── ADR-031 ラムダ式の値の型 ──

test('ADR-031 例 1：(Runnable) () -> … は Runnable の値。ほかのインターフェースではない', () => {
  const src = `import java.util.*;\n${main([
    '        Object o = (Runnable) () -> System.out.println("run");',
    '        ((Runnable) o).run();',
    '        System.out.println((o instanceof Runnable) + " " + (o instanceof Comparator));',
  ].join('\n'))}`;
  assert.deepEqual(output(src), ['run', 'true false']);
});

test('ADR-031 例 2：Iterable に入れたラムダ式を拡張 for で回す。iterator()・hasNext()・next() の所に止まる', () => {
  const src = `import java.util.*;\n${main([
    '        Iterable<Integer> it = () -> List.of(1, 2, 3).iterator();',
    '        int sum = 0;',
    '        for (int x : it) sum += x;',
    '        System.out.println(sum);',
  ].join('\n'))}`;
  assert.deepEqual(output(src), ['6']);
  const calls = new JavaDebugger(src).trace.filter(e => e.nodeType === 'IteratorCall' && e.phase === 'enter');
  assert.equal(calls.length, 1 + 4 + 3);
});

// ── ADR-032 総称メソッドの型引数を、代入先の型から決める ──

const withMethods = (methods, body) => `import java.util.*;\npublic class Main {\n${methods}\n    public static void main(String[] args) {\n${body}\n    }\n}\n`;

test('ADR-032 例 1：Comparator<String> c = rev(); の T は String。コールスタックに <String>rev と出る', () => {
  const src = withMethods('    static <T extends Comparable<T>> Comparator<T> rev() {\n        return (a, b) -> b.compareTo(a);\n    }',
    '        Comparator<String> c = rev();\n        System.out.println(c.compare("a", "b"));');
  assert.deepEqual(output(src), ['1']);
  assert.ok(new JavaDebugger(src).trace.some(e => e.callStack.at(-1)?.name === '<String>rev'));
});

test('ADR-032 例 2：List<Number> の変数・引数に List.of(1, 2) が入る', () => {
  const src = withMethods('    static int size(List<Number> xs) { return xs.size(); }',
    '        List<Number> xs = List.of(1, 2.5);\n        System.out.println(xs + " " + size(List.of(1, 2)));');
  assert.deepEqual(output(src), ['[1, 2.5] 2']);
});

test('ADR-032 例 3：String s = empty(); は、List<T> が String に入らないコンパイルエラー', () => {
  const e = compileError(withMethods('    static <T> List<T> empty() { return new ArrayList<>(); }', '        String s = empty();'));
  assert.equal(e.javac, 'incompatible types: no instance(s) of type variable(s) T exist so that List<T> conforms to String');
});

// ── ADR-033 境界が組み込みの型の型パラメータの値 ──

test('ADR-033 例 1：<T extends List<Integer>> の値で、拡張 for と size() が動く', () => {
  const src = withMethods('    static <T extends List<Integer>> int total(T xs) {\n        int s = 0;\n        for (int x : xs) s += x;\n        return s + xs.size();\n    }',
    '        System.out.println(total(List.of(1, 2)));');
  assert.deepEqual(output(src), ['5']);
});

test('ADR-033 例 2：<E, T extends Collection<E>> の E は、渡したリストの要素の型', () => {
  const src = withMethods('    static <E, T extends Collection<E>> E first(T xs) { return xs.iterator().next(); }',
    '        System.out.println(first(List.of(3)) + 1);');
  assert.deepEqual(output(src), ['4']);
});

test('ADR-033 例 3：<T extends List<? extends Number>> の値には、要素を足せない（javac と同じ文面）', () => {
  const e = compileError(withMethods('    static <T extends List<? extends Number>> void f(T xs) {\n        xs.add(1);\n    }', '        f(new ArrayList<Integer>());'));
  assert.match(e.javac, /^no suitable method found for add\(int\)/);
});

// ── ADR-034 まだ対応していないクラス・メソッドを、書き間違いと言わない（台帳 XR-074） ──

const saysJaEn = (src, ja, en) => {
  const e = compileError(src);
  assert.ok(e, 'コンパイルエラーにならない');
  assert.ok(e.message.includes(ja), `日本語：${e.message}`);
  assert.equal(e.javac, en);
};

test('ADR-034 例 1：BigDecimal は「Java にはありますが、まだ対応していません」、BigDecimol はつづりの注意（日英）', () => {
  saysJaEn(main('        BigDecimal b = null;'), 'BigDecimal（java.math.BigDecimal）は Java にはありますが、このツールはまだ対応していません', 'java.math.BigDecimal exists in Java, but it is not supported yet');
  saysJaEn(main('        System.out.println(BigDecimal.valueOf(3));'), 'は Java にはありますが、', 'java.math.BigDecimal exists in Java, but it is not supported yet');
  saysJaEn(main('        BigDecimol b = null;'), '型 BigDecimol が見つかりません（クラス名のつづりを確かめてください）', 'cannot find symbol');
  saysJaEn(main('        System.out.println(java.util.Lisst.of(1));'), '「Lisst」という変数は宣言されていません', 'cannot find symbol');
});

test('ADR-034 例 2：codePointAt は未対応、lenght はつづりの注意。リスト・static・メソッド参照も（日英）', () => {
  const yet = (what) => `${what} は Java にはありますが、このツールはまだ対応していません`;
  saysJaEn(main('        int c = "abc".codePointAt(0);'), yet('String の codePointAt(…)'), 'String.codePointAt(…) exists in Java, but it is not supported yet');
  saysJaEn(main('        int c = "abc".lenght();'), 'String に lenght(…) はありません（つづりを確かめてください）', 'cannot find symbol');
  saysJaEn(`import java.util.*;\n${main('        new ArrayList<Integer>().trimToSize();')}`, yet('リスト（ArrayList）の trimToSize(…)'), 'ArrayList.trimToSize(…) exists in Java, but it is not supported yet');
  saysJaEn(`import java.util.function.*;\n${main('        Function<Integer, Integer> f = Function.identity();')}`, yet('Function の identity(…)'), 'Function.identity(…) exists in Java, but it is not supported yet');
  saysJaEn(`import java.util.function.*;\n${main('        Function<Integer, Integer> f = Integer::reverse;')}`, yet('Integer の reverse(…)'), 'Integer.reverse(…) exists in Java, but it is not supported yet');
  saysJaEn(`import java.util.function.*;\n${main('        Supplier<Integer> s = Supplier.foo();')}`, 'Supplier に foo(…) はありません（つづりを確かめてください', 'cannot find symbol');
});

test('ADR-034 例 2 の続き：例外・enum・自作の比べ方の値の、継いだメソッド。表にないクラスの static は両方を書く（日英）', () => {
  const yet = (ja, en) => [`${ja} は Java にはありますが、このツールはまだ対応していません`, `${en} exists in Java, but it is not supported yet`];
  saysJaEn(main('        try { int x = 1 / 0; } catch (Exception e) { e.printStackTrace(); }'), ...yet('ArithmeticException の printStackTrace(…)', 'ArithmeticException.printStackTrace(…)'));
  saysJaEn(withMethods('    static class My extends RuntimeException { }', '        new My().getStackTrace();'), ...yet('RuntimeException の getStackTrace(…)', 'RuntimeException.getStackTrace(…)'));
  saysJaEn(withMethods('    enum Color { RED }', '        Color.RED.getDeclaringClass();'), ...yet('Enum の getDeclaringClass(…)', 'Enum.getDeclaringClass(…)'));
  saysJaEn(main('        new RuntimeException("x").getMesage();'), 'クラス RuntimeException にメソッド getMesage はありません', 'cannot find symbol');
  saysJaEn(main('        RuntimeException.foo();'), 'つづりを確かめてください。まだ対応していないだけかもしれません', 'cannot find symbol (check the spelling; it may also just not be supported yet)');
});

test('ADR-034 例 3：System.err は未対応、Sytem.out はつづりの注意（日英）', () => {
  saysJaEn(main('        System.err.println("e");'), 'System.err は Java にはありますが、このツールはまだ対応していません', 'System.err exists in Java, but it is not supported yet');
  saysJaEn(main('        System.eer.println("e");'), 'System に eer はありません（つづりを確かめてください）', 'cannot find symbol');
  saysJaEn(main('        Sytem.out.println("e");'), '「Sytem」という変数は宣言されていません', 'cannot find symbol');
});

test('ADR-034 例 4：ほかのライブラリの import から来た名前は、つづりと未対応の両方を書く（日英）', () => {
  for (const imp of ['import com.example.Foo;', 'import com.example.*;']) {
    saysJaEn(`${imp}\n${main('        Foo f = null;')}`, 'つづりを確かめてください。まだ対応していないだけかもしれません', 'cannot find symbol (Foo: check the spelling; it may also just not be supported yet)');
  }
});

test('ADR-034 例 6（台帳 XR-085）：implements LongSupplier・extends LinkedList<T> は未対応、書き間違いの extends はつづりの注意（日英）', () => {
  saysJaEn(`import java.util.function.LongSupplier;\n${withMethods('    static class C implements LongSupplier { public long getAsLong() { return 5L; } }', '')}`,
    'LongSupplier（java.util.function.LongSupplier）を実装する・継ぐ（implements・extends）書き方は、このツールはまだ対応していません', 'implementing java.util.function.LongSupplier is not supported yet');
  saysJaEn(`import java.util.*;\n${withMethods('    static class L<T> extends LinkedList<T> { }', '')}`,
    'LinkedList（java.util.LinkedList）を継ぐ（extends）書き方は、このツールはまだ対応していません', 'extending java.util.LinkedList is not supported yet');
  saysJaEn(withMethods('    static class L extends Foo<String> { }', ''), 'クラス Foo<String> が見つかりません', 'cannot find symbol');
  saysJaEn(withMethods('    static class L implements Bar<String> { }', ''), 'インターフェース Bar が見つかりません', 'cannot find symbol');
});

test('ADR-034 例 7：Map.Entry.comparingByKey()・comparingByValue() は未対応の知らせ、書き間違いはつづりの注意（日英）', () => {
  const sort = (call) => `import java.util.*;\n${main(`        List<Map.Entry<String, Integer>> es = new ArrayList<>(Map.of("b", 2).entrySet());\n        es.sort(${call});`)}`;
  saysJaEn(sort('Map.Entry.comparingByKey()'), 'Map.Entry の comparingByKey(…) は Java にはありますが、このツールはまだ対応していません', 'Entry.comparingByKey(…) exists in Java, but it is not supported yet');
  saysJaEn(sort('Map.Entry.comparingByValue()'), 'Map.Entry の comparingByValue(…) は Java にはありますが、このツールはまだ対応していません', 'Entry.comparingByValue(…) exists in Java, but it is not supported yet');
  saysJaEn(sort('Map.Entry.comparingByValue(Comparator.reverseOrder())'), 'このツールはまだ対応していません', 'Entry.comparingByValue(…) exists in Java, but it is not supported yet');
  saysJaEn(sort('java.util.Map.Entry.comparingByKey()'), 'このツールはまだ対応していません', 'Entry.comparingByKey(…) exists in Java, but it is not supported yet');
  saysJaEn(`import java.util.Map.Entry;\n${sort('Entry.comparingByKey()')}`, 'このツールはまだ対応していません', 'Entry.comparingByKey(…) exists in Java, but it is not supported yet');
  saysJaEn(sort('Map.Entry.comparingByKeys()'), 'Map.Entry に comparingByKeys(…) はありません（つづりを確かめてください）', 'cannot find symbol');
});

test('ADR-034 例 5：パッケージ名から書いた java.util.concurrent.Executors が動く', () => {
  assert.deepEqual(output(main('        var p = java.util.concurrent.Executors.newFixedThreadPool(1);\n        p.submit(() -> System.out.println("run"));\n        p.shutdown();')), ['run']);
});

// ── ADR-035 初期化ブロックと import static（台帳 XR-075） ──

test('ADR-035 例 1：static { } の中の文に 1 つずつ止まる。コンストラクタのないクラスの { } では、P() の箱に this と k が見える', () => {
  const src = withMethods([
    '    static int[] sq = new int[3];',
    '    static {',
    '        for (int i = 0; i < 3; i++)',
    '            sq[i] = i * i;',
    '    }',
    '    static class P { int x;',
    '        {',
    '            int k = 2;',
    '            x = k;',
    '        }',
    '    }',
  ].join('\n'), '        System.out.println(sq[2] + new P().x);');
  assert.deepEqual(output(src), ['6']);
  const lines = stops(src).map(s => s.line);
  // static { } の中の代入に、i が 0・1・2 のときに止まる。箱の名前は static { }
  const inStatic = stops(src).filter(x => x.line === 6);
  assert.deepEqual([...new Set(inStatic.map(x => x.vars.i))], [0, 1, 2]);
  assert.equal(new JavaDebugger(src).trace.find(e => e.loc.line === 6).callStack.at(-1).name, 'static { }');
  // static { } のあと main の前に、フレームのない記録がある（呼び出し木が、main を static { } の続きと見ないように）
  const names = new JavaDebugger(src).trace.map(e => e.callStack[0]?.name ?? '');
  assert.equal(names[names.indexOf('main') - 1], '');
  assert.ok(lines.indexOf(10) >= 0 && lines.indexOf(11) > lines.indexOf(10));
  assert.ok(!lines.includes(4) && !lines.includes(9), 'ブロックの始まりには止まらない');
  const at = stops(src).find(s => s.line === 11 && s.vars.k === 2);
  assert.deepEqual(Object.keys(at.vars), ['this', 'k']);
  const ev = new JavaDebugger(src).trace.find(e => e.loc.line === 11);
  assert.equal(ev.callStack.at(-1).name, 'P');
});

test('ADR-035 例 2：フィールドの初期化子の x は、コンストラクタの引数でなくフィールド（new P(100).y は 6）', () => {
  assert.deepEqual(output(withMethods('    static class P { int x = 5; int y = x + 1; P(int x) { } }', '        System.out.println(new P(100).y);')), ['6']);
  // super(…) を書いたコンストラクタ・初期化ブロックの中も
  assert.deepEqual(output(withMethods('    static class P { int x = 5; int y; { y = x + 1; } P(int x) { super(); } }', '        System.out.println(new P(100).y);')), ['6']);
});

test('ADR-035 例 3：import static した max・sqrt・PI が使える。ない名前は import の行の誤り。自分のクラスのメソッドが先', () => {
  assert.deepEqual(output(`import static java.lang.Math.max;\n${main('        System.out.println(max(1, 2));')}`), ['2']);
  assert.deepEqual(output(`import static java.lang.Math.*;\n${main('        System.out.println(sqrt(4) + " " + (PI > 3));')}`), ['2.0 true']);
  const e = compileError(`import static java.lang.Math.maxx;\n${main('        System.out.println(maxx(1, 2));')}`);
  assert.deepEqual([e.loc.line, e.javac], [1, 'cannot find symbol']);
  assert.deepEqual(output(`import static java.lang.Math.*;\n${withMethods('    static int abs(int n) { return 7; }', '        System.out.println(abs(-1));')}`), ['7']);
  // まだ対応していないクラスは、そう知らせる（ADR-034）
  assert.match(compileError(`import static java.time.Instant.now;\n${main('        System.out.println(now());')}`).message, /Java にはありますが/);
  assert.match(compileError(`import static com.example.Foo.bar;\n${main('        bar();')}`).message, /まだ対応していないだけかもしれません/);
});

test('ADR-035 例 4：static の初期化の中の例外は ExceptionInInitializerError、2 回目は NoClassDefFoundError', () => {
  const use = '        try { System.out.println(Bad.v); } catch (Throwable e) { System.out.println(e); }';
  assert.deepEqual(output(withMethods('    static class Bad { static int v = 1 / 0; }', `${use}\n${use}`)),
    ['java.lang.ExceptionInInitializerError', 'java.lang.NoClassDefFoundError: Could not initialize class Main$Bad']);
});

// ── ADR-036 メソッドの中のクラスと new ArrayList<>() {{ add(1); }}（台帳 XR-075） ──

test('ADR-036 例 1：メソッドの中のクラスが使える。tax() の箱に this と外側の変数 rate が見え、宣言の行には止まらない', () => {
  const src = withMethods([
    '    static int total(int[] xs, int rate) {',
    '        class Item {',
    '            final int price;',
    '            Item(int price) { this.price = price; }',
    '            int tax() {',
    '                return price * rate / 100;',
    '            }',
    '        }',
    '        int sum = 0;',
    '        for (int x : xs) sum += new Item(x).tax();',
    '        return sum;',
    '    }',
  ].join('\n'), '        System.out.println(total(new int[] { 100, 250 }, 10));');
  assert.deepEqual(output(src), ['35']);
  const at = stops(src).find(s => s.line === 8);
  assert.deepEqual([Object.keys(at.vars), at.vars.rate], [['this', 'rate'], 10]);
  assert.ok(!stops(src).some(s => s.line === 4), 'クラスの宣言の行には止まらない');
  assert.ok(!new JavaDebugger(src).trace.some(e => e.nodeType === 'LocalClassDeclaration'));
  // ループの各回・再帰の各段で、その回の変数を写す
  assert.deepEqual(output(main([
    '        java.util.List<java.util.function.Supplier<String>> out = new java.util.ArrayList<>();',
    '        for (int i = 0; i < 3; i++) { int k = i * 10; class Tag { String s() { return "t" + k; } } out.add(() -> new Tag().s()); }',
    '        for (java.util.function.Supplier<String> s : out) System.out.println(s.get());',
  ].join('\n'))), ['t0', 't10', 't20']);
  // 本物の名前
  assert.deepEqual(output(main('        class Item { }\n        System.out.println(new Item().getClass().getName() + " " + new Item().getClass().getSimpleName());')), ['Main$1Item Item']);
});

test('ADR-036 例 2：main の中の record をストリームで使える。record の中から外側の変数は使えない', () => {
  assert.deepEqual(output(`import java.util.*;\n${main('        record Score(String name, int pt) { }\n        System.out.println(List.of("a", "bb").stream().map(s -> new Score(s, s.length())).toList());')}`),
    ['[Score[name=a, pt=1], Score[name=bb, pt=2]]']);
  const e = compileError(main('        int k = 1;\n        record P(int x) { int sum() { return x + k; } }'));
  assert.deepEqual([e.loc.line, e.javac], [4, 'non-static variable k cannot be referenced from a static context']);
  assert.match(e.message, /record の中では、外側の変数 k は使えません（class なら使えます）/);
});

test('ADR-036 例 3：メソッドの中のクラスを、宣言した { } の外や宣言より前で使うとコンパイルエラー', () => {
  const e = compileError(withMethods('    static void f() { new Node(); }', '        class Node { }'));
  assert.deepEqual([e.loc.line, e.javac], [3, 'cannot find symbol']);
  assert.match(e.message, /クラス Node は、宣言した \{ \} の中だけで使えます/);
  assert.equal(compileError(main('        Node n = null;\n        class Node { }')).loc.line, 3);
  assert.equal(compileError(main('        { class Node { } }\n        Node n = null;')).loc.line, 4);
  // 同じ名前のクラスが 2 つあるプログラムは、まだ対応していない（そう知らせる）
  assert.match(compileError(withMethods('    static void f() { class Node { } }', '        class Node { }')).message, /まだ対応していません/);
});

test('ADR-036 例 4：new ArrayList<>() {{ add(1); add(2); }} は、add の文に 1 つずつ止まり、Main$1 の箱の this に要素が増える', () => {
  const src = `import java.util.*;\n${main([
    '        List<Integer> xs = new ArrayList<>() {{',
    '            add(1);',
    '            add(2);',
    '        }};',
    '        System.out.println(xs + " " + xs.equals(List.of(1, 2)) + " " + (xs.getClass() == ArrayList.class));',
  ].join('\n'))}`;
  assert.deepEqual(output(src), ['[1, 2] true false']);
  const { trace } = new JavaDebugger(src);
  const at = (line) => trace.find(e => e.loc.line === line);
  assert.deepEqual([5, 6].map(l => [at(l).callStack.at(-1).name, at(l).env[0].this ? [...at(l).env[0].this] : [...at(l).frameEnvs.at(-1).this]]), [['Main$1', []], ['Main$1', [1]]]);
  const lines = stops(src).map(s => s.line);
  assert.ok(lines.includes(5) && lines.indexOf(6) > lines.lastIndexOf(5));
  assert.equal(at(8).callStack.at(-1).varTypes.xs, 'List<Integer>');
  // 外側のクラスに同じ名前のメソッドがあっても、リストの add
  assert.deepEqual(output(`import java.util.*;\n${withMethods('    static void add(int x) { System.out.println("Main.add"); }', '        System.out.println(new ArrayList<Integer>() {{ add(7); }});')}`), ['[7]']);
  assert.equal(compileError(`import java.util.*;\n${main('        List<Integer> xs = new ArrayList<>() {{ add("a"); }};')}`).loc.line, 4);
});

test('ADR-036 例 5：Arrays.sort(配列) は、自作の compareTo・enum の順で並べる。null があれば NullPointerException', () => {
  const P = '    static class P implements Comparable<P> { int k; P(int k) { this.k = k; } public int compareTo(P o) { return k - o.k; } public String toString() { return "P" + k; } }';
  assert.deepEqual(output(`import java.util.*;\n${withMethods(P, '        P[] ps = { new P(5), new P(4), new P(9) };\n        Arrays.sort(ps);\n        System.out.println(Arrays.toString(ps));')}`), ['[P4, P5, P9]']);
  assert.deepEqual(output(`import java.util.*;\n${main('        String[] s = { "b", null };\n        try { Arrays.sort(s); } catch (NullPointerException e) { System.out.println("npe"); }')}`), ['npe']);
});

// ── ADR-037 BigInteger と、== で比べられる型の組 ──

const big = (...body) => `import java.math.BigInteger;\n${main(body.map(l => `        ${l}`).join('\n'))}`;

test('ADR-037 例 1：階乗の途中の BigInteger は、変数の値が数で見える', () => {
  const src = big('BigInteger r = BigInteger.ONE;', 'for (int i = 2; i <= 30; i++) {', '    r = r.multiply(BigInteger.valueOf(i));', '}', 'System.out.println(r);');
  assert.deepEqual(output(src), ['265252859812191058636308480000000']);
  const { trace } = new JavaDebugger(src);
  const seen = [...new Set(trace.map(e => e.env.find(f => 'r' in f)?.r).filter(v => v !== undefined && v !== null).map(v => javai.repr(v)))];
  assert.deepEqual(seen.slice(0, 4), ['1', '2', '6', '24']);
  assert.equal(trace.find(e => e.callStack.at(-1)?.varTypes?.r).callStack.at(-1).varTypes.r, 'BigInteger');
});

test('ADR-037 例 2：BigInteger は + で足せない。a.add(5) も誤り。toByteArray は「まだ対応していません」', () => {
  const bad = (line) => { const e = compileError(big('BigInteger a = BigInteger.TEN;', line)); return [e.loc.line, e.javac]; };
  assert.deepEqual(bad('BigInteger b = a + a;'), [5, "bad operand types for binary operator '+'"]);
  assert.deepEqual(bad('BigInteger b = a.add(5);'), [5, 'no suitable method found for add(int)']);
  assert.deepEqual(bad('byte[] b = a.toByteArray();'), [5, 'BigInteger.toByteArray(…) exists in Java, but it is not supported yet']);
});

test('ADR-037 例 3：BigInteger.valueOf(500) どうしの == は false、equals は true。valueOf(5) は同じ物', () => {
  assert.deepEqual(output(big('BigInteger a = BigInteger.valueOf(500), b = BigInteger.valueOf(500);', 'System.out.println((a == b) + " " + a.equals(b) + " " + (BigInteger.valueOf(5) == BigInteger.valueOf(5)));')), ['false true true']);
});

test("ADR-037 例 4：s == 'a'・s == 5 はコンパイルエラー。Object と String、Number と Integer は比べられる", () => {
  for (const [c, javac, ja] of [["s == 'a'", "bad operand types for binary operator '=='", /1 文字の文字列は "a" のように/], ['s != 5', "bad operand types for binary operator '!='", /String と int は比べられません/], ['w == s', 'incomparable types: Integer and String', /Integer と String は比べられません/]]) {
    const e = compileError(main(`        String s = "a"; Integer w = 5;\n        System.out.println(${c});`));
    assert.deepEqual([e?.loc.line, e?.javac], [4, javac], c);
    assert.match(e.message, ja);
  }
  assert.deepEqual(output(main('        String s = "a"; Integer w = 5; Object o = s; Number n = w;\n        System.out.println((o == s) + " " + (n == w) + " " + (w == 5) + " " + (s == null));')), ['true true true false']);
});

test('ADR-037：BigInteger の JSON の形・repr・typeName', () => {
  const { trace } = new JavaDebugger(big('BigInteger r = BigInteger.TWO.pow(70);', 'System.out.println(r);'));
  const r = trace.at(-1).env.find(f => 'r' in f)?.r ?? trace.findLast(e => e.env.some(f => f.r)).env.find(f => f.r).r;
  assert.deepEqual([javai.toJSON(r), javai.repr(r), javai.typeName(r)], [{ type: 'BigInteger', value: '1180591620717411303424' }, '1180591620717411303424', 'BigInteger']);
});

// ── ADR-038 日付と時刻 ──

const timeMain = (...body) => `import java.time.*;\nimport java.time.temporal.ChronoUnit;\n${main(body.map(l => `        ${l}`).join('\n'))}`;

test('ADR-038 例 1：LocalDate の変数は 2026-12-29 と 1 語で見え、plusDays の結果を入れると変わる', () => {
  const src = timeMain('LocalDate due = LocalDate.of(2026, 12, 29);', 'due.plusDays(1);', 'due = due.plusDays(3);', 'LocalDate end = LocalDate.of(2027, 2, 4);', 'System.out.println(due + " " + ChronoUnit.DAYS.between(due, end) + " " + Period.between(due, end));');
  assert.deepEqual(output(src), ['2027-01-01 34 P1M3D']);
  const { trace } = new JavaDebugger(src);
  const seen = [...new Set(trace.map(e => e.env.find(f => 'due' in f)?.due).filter(v => v !== undefined && v !== null).map(v => javaValueModel.literal(v)))];
  assert.deepEqual(seen, ['2026-12-29', '2027-01-01']);
  const last = trace.at(-1).env.find(f => 'due' in f) ?? trace.findLast(e => e.env.some(f => f.due)).env.find(f => f.due);
  assert.deepEqual([javai.toJSON(last.due), javai.repr(last.due), javai.typeName(last.due)], [{ type: 'LocalDate', value: '2027-01-01' }, '2027-01-01', 'LocalDate']);
});

test('ADR-038 例 2：曜日で switch できる。定数の書き間違いはコンパイルエラー', () => {
  const src = (sat) => timeMain('LocalDate due = LocalDate.of(2026, 12, 27);', 'DayOfWeek w = due.getDayOfWeek();', `System.out.println(w + " " + switch (w) { case ${sat}, SUNDAY -> "rest"; default -> "work"; });`);
  assert.deepEqual(output(src('SATURDAY')), ['SUNDAY rest']);
  const e = compileError(src('SATERDAY'));
  assert.deepEqual([e.loc.line, e.javac], [7, 'cannot find symbol']);
  assert.match(e.message, /enum の DayOfWeek に、定数 SATERDAY はありません/);
});

test('ADR-038 例 3：9:30 から 18:15 までの長さは PT8H45M、525 分', () => {
  assert.deepEqual(output(timeMain('Duration len = Duration.between(LocalTime.of(9, 30), LocalTime.of(18, 15));', 'System.out.println(len + " " + len.toMinutes() + " " + LocalDate.of(2026, 1, 31).plusMonths(1));')), ['PT8H45M 525 2026-02-28']);
});

test('ADR-038 例 4：ない日付は DateTimeException、読めない文字列は DateTimeParseException（日本語の説明つき）', () => {
  const run = (line) => compileError(timeMain(line)).message;   // 実行時エラーで止まる
  assert.match(run('LocalDate d = LocalDate.of(2026, 2, 29);'), /日付や時刻にできない値です。java\.time\.DateTimeException: Invalid date 'February 29' as '2026' is not a leap year/);
  assert.match(run('LocalDate d = LocalDate.parse("2026/01/05");'), /2026-01-05 の形で書きます.*java\.time\.format\.DateTimeParseException: Text '2026\/01\/05' could not be parsed at index 4/);
});

test('ADR-038 例 5：new LocalDate(…) と a < b はコンパイルエラー。import を忘れたら、その文面', () => {
  const e = compileError(timeMain('LocalDate d = new LocalDate(2026, 1, 5);'));
  assert.deepEqual([e.loc.line, e.javac], [5, 'LocalDate(int,int,int) has private access in LocalDate']);
  assert.match(e.message, /LocalDate\.of\(…\) で作ります/);
  assert.equal(compileError(timeMain('LocalDate a = LocalDate.MIN;', 'boolean b = a < a;')).javac, "bad operand types for binary operator '<'");
  assert.match(compileError(main('        LocalDate a = null;')).message, /import java\.time\.LocalDate; を書きます/);
  assert.match(compileError(timeMain('ZonedDateTime z = null;')).message, /Java にはありますが、このツールはまだ対応していません/);
  // 同じ名前の自作のクラスは、そのまま使える
  assert.deepEqual(output(withMethods('    static class Period { int n = 3; int days() { return n; } }', '        Period p = new Period();\n        System.out.println(p.days() + p.n);')), ['6']);
});

test('ADR-038 例 6：List.of(配列)・Set.of(配列)・Stream.of(配列) は、要素の並びになる', () => {
  assert.deepEqual(output(`import java.util.*;\nimport java.util.stream.*;\n${main('        String[] a = { "x", "y" };\n        List<String> l = List.of(a);\n        System.out.println(l + " " + l.size() + " " + Set.of(a).contains("y") + " " + Stream.of(a).count() + " " + List.of(new int[] { 1, 2 }).size());')}`), ['[x, y] 2 true 2 1']);
});

test('ADR-038 例 7：自作の enum の case の書き間違い（case GREAN:）は、その行のコンパイルエラー', () => {
  const e = compileError(withMethods('    enum Color { RED, GREEN }', '        Color c = Color.RED;\n        switch (c) {\n            case RED: break;\n            case GREAN: break;\n        }'));
  assert.equal(e.javac, 'cannot find symbol');
  assert.match(e.message, /enum の Color に、定数 GREAN はありません（RED・GREEN）/);
});

test('ADR-038：now() は今の日付。Thread.sleep で眠った分だけ、時刻が進む', () => {
  const [year, ms] = output(`import java.time.*;\npublic class Main {\n    public static void main(String[] args) throws InterruptedException {\n        LocalDateTime a = LocalDateTime.now();\n        Thread.sleep(3000);\n        System.out.println(LocalDate.now().getYear());\n        System.out.println(Duration.between(a, LocalDateTime.now()).toMillis());\n    }\n}\n`);
  assert.ok(Math.abs(Number(year) - new Date().getFullYear()) <= 1);
  assert.ok(Number(ms) >= 2990 && Number(ms) < 60000, ms);
});

// ── ADR-039 AbstractMap.SimpleEntry（キーと値の組） ──

const entryMain = (...body) => `import java.util.*;\n${main(body.map(l => `        ${l}`).join('\n'))}`;

test('ADR-039 例 1：new AbstractMap.SimpleEntry<>("a", 1) の変数は key と value を持つ物に見え、setValue で value が変わる（同じ物を指す変数からも）', () => {
  const src = entryMain('AbstractMap.SimpleEntry<String, Integer> e = new AbstractMap.SimpleEntry<>("a", 1);', 'Map.Entry<String, Integer> same = e;', 'e.setValue(5);', 'System.out.println(e + " " + same.getValue());');
  assert.deepEqual(output(src), ['a=5 5']);
  const { trace } = new JavaDebugger(src);
  const at = (ev) => ev.env.find(f => 'same' in f);
  const first = trace.find(ev => at(ev)?.same), last = trace.findLast(ev => at(ev)?.same);
  const e = at(first).e;
  assert.equal(javaValueModel.kind(e), 'object');
  assert.deepEqual(javaValueModel.entries(e).map(([k, v]) => [k, javai.repr(v)]), [['key', 'a'], ['value', '1']]);
  assert.equal(javaValueModel.label(e), 'AbstractMap.SimpleEntry');
  assert.equal(at(last).e, at(last).same);
  assert.deepEqual(javaValueModel.entries(at(last).same).map(([k, v]) => [k, javai.repr(v)]), [['key', 'a'], ['value', '5']]);
  assert.deepEqual(javai.toJSON(at(last).e), { type: 'entry', key: { type: 'String', value: 'a' }, value: 5 });
});

test('ADR-039 例 2：Map.Entry として渡せる・比べられる。SimpleImmutableEntry の setValue は UnsupportedOperationException', () => {
  assert.deepEqual(output(entryMain('Map.Entry<String, Integer> a = new AbstractMap.SimpleEntry<>("k", 1);', 'List<Map.Entry<String, Integer>> list = new ArrayList<>();', 'list.add(a);',
    'System.out.println(list + " " + a.equals(Map.entry("k", 1)) + " " + a.getClass().getName());')), ['[k=1] true java.util.AbstractMap$SimpleEntry']);
  assert.throws(() => new JavaDebugger(entryMain('Map.Entry<String, Integer> f = new AbstractMap.SimpleImmutableEntry<>("z", 9);', 'f.setValue(1);')), /5行目.*java\.lang\.UnsupportedOperationException/);
});

test('ADR-039 例 3：import がなければ、その行のコンパイルエラー。SimpleEntry とだけ書いたら書き方を知らせる（日英）', () => {
  saysJaEn(main('        var e = new AbstractMap.SimpleEntry<>("a", 1);'), 'AbstractMap を使うには、ファイルの先頭に import java.util.AbstractMap; を書きます', 'package AbstractMap does not exist');
  saysJaEn(entryMain('SimpleEntry<String, Integer> e = null;'), 'SimpleEntry を使うには、AbstractMap.SimpleEntry と書くか、ファイルの先頭に import java.util.AbstractMap.SimpleEntry; を書きます', 'cannot find symbol');
  saysJaEn(entryMain('Map.Entry<String, Integer> e = new AbstractMap.SimpleEntry<>("a");'), 'SimpleEntry を作るときに渡せるのは、キーと値 か Map.Entry です', 'cannot infer type arguments for SimpleEntry<>');
  saysJaEn(withMethods('    static class P extends AbstractMap.SimpleEntry<String, Integer> { P() { super("a", 1); } }', ''), 'AbstractMap.SimpleEntry を継ぐ（extends）書き方は、このツールはまだ対応していません', 'extending java.util.AbstractMap.SimpleEntry is not supported yet');
  saysJaEn(withMethods('    static class Q implements Map.Entry<String, Integer> { }', ''), 'Map.Entry を実装する（implements）書き方は、このツールはまだ対応していません', 'implementing java.util.Map.Entry is not supported yet');
  assert.deepEqual(output(`import java.util.AbstractMap.SimpleEntry;\n${main('        SimpleEntry<String, Integer> e = new SimpleEntry<>("a", 1);\n        System.out.println(e);')}`), ['a=1']);
});

test('ADR-039 例 4：SimpleEntry は Map.Entry の下の型。変数の型は SimpleEntry<String,Integer> と見え、Map.Entry・SimpleImmutableEntry の値は入れられない（日英）', () => {
  const src = entryMain('AbstractMap.SimpleEntry<String, Integer> e = new AbstractMap.SimpleEntry<>("a", 1);', 'var v = new AbstractMap.SimpleImmutableEntry<>("b", 2);', 'Map.Entry<String, Integer> up = e;', 'System.out.println((up instanceof AbstractMap.SimpleEntry) + " " + (Map.entry("a", 1) instanceof AbstractMap.SimpleEntry));');
  assert.deepEqual(output(src), ['true false']);
  const { trace } = new JavaDebugger(src);
  const types = trace.findLast(ev => ev.callStack.at(-1)?.varTypes?.up).callStack.at(-1).varTypes;
  assert.equal(types.e, 'SimpleEntry<String,Integer>');
  assert.equal(types.up, 'Entry<String,Integer>');
  assert.equal(types.v, 'SimpleImmutableEntry');
  saysJaEn(entryMain('Map.Entry<String, Integer> f = Map.entry("a", 1);', 'AbstractMap.SimpleEntry<String, Integer> h = f;'),
    'Entry<String,Integer> の値は SimpleEntry<String,Integer> の変数に入れられません', 'incompatible types: Entry<String,Integer> cannot be converted to SimpleEntry<String,Integer>');
  saysJaEn(entryMain('var g = new AbstractMap.SimpleImmutableEntry<>("a", 1);', 'AbstractMap.SimpleEntry<String, Integer> h = g;'),
    'SimpleImmutableEntry<String,Integer> の値は SimpleEntry<String,Integer> の変数に入れられません', 'incompatible types: SimpleImmutableEntry<String,Integer> cannot be converted to SimpleEntry<String,Integer>');
  saysJaEn(entryMain('var e = new AbstractMap.SimpleEntry<>("a", 1);', 'String s = e;'), 'SimpleEntry<String,Integer> の値は String の変数に入れられません', 'incompatible types: SimpleEntry<String,Integer> cannot be converted to String');
});
