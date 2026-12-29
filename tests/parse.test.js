/**
 * parse.test.js — Lezer の木 → AST の変換と、構文エラーの説明（ADR-003・ADR-004）
 *
 * 構文エラーの javac の文面と行は oracle.test.js（tests/compile-errors）で本物と比べる。ここでは日本語の説明と、
 * ESTree の名前の AST になっていることを確かめる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, splitGenericClosers } from '../src/engine/parse.js';

const wrap = (body) => `public class Main {\n    public static void main(String[] args) {\n${body}\n    }\n}\n`;
const syntaxError = (src) => {
  try { parse(src); } catch (e) { return e; }
  return null;
};

test('入門の構文が ESTree の名前の AST になる', () => {
  const ast = parse(wrap('        int x = 1;\n        for (int i = 0; i < 3; i++) { x += i; }\n        int[] a = {1, 2};\n        for (int v : a) x++;\n        System.out.println(x > 2 ? "big" : "small");'));
  const main = ast.body[0].body.body[0];
  assert.equal(main.type, 'MethodDefinition');
  assert.equal(main.value.type, 'FunctionExpression');
  assert.deepEqual(main.value.body.body.map(s => s.type),
    ['VariableDeclaration', 'ForStatement', 'VariableDeclaration', 'ForOfStatement', 'ExpressionStatement']);
  assert.equal(main.value.body.body[0].varType, 'int');
  assert.equal(main.value.body.body[2].declarations[0].init.type, 'ArrayExpression');
  const call = main.value.body.body[4].expression;
  assert.equal(call.type, 'CallExpression');
  assert.equal(call.callee.type, 'MemberExpression');
  assert.equal(call.arguments[0].type, 'ConditionalExpression');
});

test('文には end を付けず、式にだけ付ける（PyVisualizer の ADR-008）', () => {
  const ast = parse(wrap('        int x = 1 + 2;'));
  const decl = ast.body[0].body.body[0].value.body.body[0];
  assert.equal(decl.end, null);
  assert.deepEqual(decl.declarations[0].init.end, { line: 3, column: 21 });
});

test('-2147483648 は 1 つのリテラル（int の範囲に入る）', () => {
  const ast = parse(wrap('        int m = -2147483648;'));
  const init = ast.body[0].body.body[0].value.body.body[0].declarations[0].init;
  assert.equal(init.type, 'Literal');
  assert.equal(init.value, '-2147483648');
});

const SYNTAX = [
  ['        int x = 3\n        x++;', 3, '文の終わりに「;」がありません'],
  ['        System.out.println("abc);', 3, '文字列の「"」が閉じていません'],
  ['        System.out.println((1 + 2);', 3, '「)」が足りません'],
  ['        if (true) {\n            int x = 1;', 6, '「}」が足りません'],
  ['        int x = 1;\n    }\n    }', 6, '「}」が多すぎます'],
  ['        int x = 1;\n        if x > 1 { }', 4, 'if の条件は「(」と「)」で囲みます'],
  ['        else { }', 3, '対応する if のない else があります'],
  ["        char c = 'ab';", 3, '文字（char）は'],
  ['        int x == 3;', 3, '「==」ではなく「=」'],
  ['        for i in range(3):\n            print(i)', 3, 'for の書き方が正しくありません'],
];

for (const [body, line, text] of SYNTAX) {
  test(`構文エラーの説明：${text}`, () => {
    const e = syntaxError(wrap(body));
    assert.ok(e, '構文エラーにならない');
    assert.equal(e.line, line);
    assert.match(e.message, new RegExp(`^構文エラー（${line}行目）: .*${text.replace(/[()[\]]/g, '\\$&')}`));
    assert.ok(e.javac, 'javac の文面がない');
  });
}

const UNSUPPORTED = [
  // 匿名クラスは ADR-028、初期化ブロックは ADR-035、メソッドの中のクラスは ADR-036 で対応した。本体の中のクラスは、まだ
  ['        Object o = new Object() { class In { } };', '匿名クラスの中のクラス'],
  ['        class A { class B { } }', 'メソッドの中のクラスの中のクラス'],
  // 文の受け皿（知らない種類の文）の例だった synchronized は、ADR-023 で対応した。ラムダ式は Phase 5 で対応した（ADR-010）
  ['        float f = 1;', null],   // float は検査（check.js）で「まだ対応していません」
];

for (const [body, what] of UNSUPPORTED.filter(([, w]) => w)) {
  test(`まだ対応していない構文は、そう分かるメッセージにする：${what}`, () => {
    const e = syntaxError(wrap(body));
    assert.ok(e);
    assert.ok(e.message.includes(`${what} はまだ対応していません`), e.message);
  });
}

test('総称のうち、まだ対応しない書き方は「まだ対応していません」と止める（ADR-015 の決定 2。総称のインターフェース・継承は ADR-025 で足した）', async () => {
  const { JavaDebugger } = await import('../src/engine/java-debugger.js');
  const cls = (decl) => `public class Main {\n    ${decl}\n    public static void main(String[] args) { }\n}\n`;
  for (const [src, what] of [
    [cls('static class Box { <U> Box(U x) { } }'), 'ジェネリクスのコンストラクタ'],
    [cls('static <T extends Comparable<T> & Runnable> void f(T x) { }'), '型パラメータの複数の境界（&）'],
    [wrap('        Object o = new <String>Object();'), '型引数つきの new（new <T>…）'],
  ]) {
    const e = syntaxError(src);
    assert.ok(e?.message.includes(`${what} はまだ対応していません`), `${what}：${e?.message}`);
  }
  // 総称クラス・総称メソッド・総称のインターフェース・総称クラスの継承は読める（ADR-015・ADR-025）
  assert.equal(syntaxError(cls('static class Pair<K, V> { K k; V v; }\n    static <T extends Comparable<T>> T max(T a, T b) { return a; }')), null);
  assert.equal(syntaxError(cls('interface Stack<T> { void push(T x); }')), null);
  new JavaDebugger(cls('static class Box<T> { T v; }\n    static class IntBox extends Box<Integer> { }'));
});

test('record は読める（ADR-020）。ジェネリクスの record は「まだ対応していません」（interface・enum は Phase 5 で対応した。ADR-008）', () => {
  assert.equal(syntaxError('record P(int x) {}'), null);
  const e = syntaxError('record Box<T>(T v) {}');
  assert.match(e.message, /ジェネリクスのレコード はまだ対応していません/);
  assert.equal(syntaxError('interface A {}'), null);
  assert.equal(syntaxError('enum C { R }'), null);
});

test('switch の型パターン：レコードのパターンは「まだ対応していません」、空の when は構文エラー（ADR-020）', () => {
  const body = (c) => `class Main {\n  static String f(Object o) {\n    return switch (o) {\n      ${c}\n      default -> "d";\n    };\n  }\n}`;
  let e = syntaxError(body('case Integer(int x) -> "a";'));
  assert.match(e.message, /レコードのパターン（case 型\(…\)） はまだ対応していません/);
  assert.equal(e.line, 4);
  e = syntaxError(body('case Integer i when -> "a";'));
  assert.match(e.message, /when の後ろの条件を読み取れません/);
  assert.equal(e.line, 4);
  // 文字列・コメントの中の「case 型 名前 ->」は置き換えない
  assert.equal(syntaxError(body('case String s -> "case Integer i -> x"; // case Long l ->')), null);
});

// ── 式の木の形（優先順位・結合の向き）。@lezer/cpp では *p = *q が *(p = *q) と読まれる誤りがあった（CppVisualizer）。
// ここでは紛らわしい形を、期待する読み方（かっこを付けた形）と比べる。大量の式の比較は tests/precedence.test.js
const paren = (n) => {
  switch (n.type) {
    case 'Identifier': return n.name;
    case 'Literal': return n.raw;
    case 'BinaryExpression': case 'LogicalExpression': case 'AssignmentExpression': return `(${paren(n.left)} ${n.operator} ${paren(n.right)})`;
    case 'ConditionalExpression': return `(${paren(n.test)} ? ${paren(n.consequent)} : ${paren(n.alternate)})`;
    case 'UnaryExpression': return `(${n.operator}${paren(n.argument)})`;
    case 'UpdateExpression': return n.prefix ? `(${n.operator}${paren(n.argument)})` : `(${paren(n.argument)}${n.operator})`;
    case 'CastExpression': return `((${n.targetType}) ${paren(n.argument)})`;
    case 'InstanceofExpression': return `(${paren(n.expression)} instanceof ${n.targetType})`;
    case 'MemberExpression': return n.computed ? `${paren(n.object)}[${paren(n.property)}]` : `${paren(n.object)}.${n.property.name}`;
    case 'CallExpression': return `${paren(n.callee)}(${n.arguments.map(paren).join(', ')})`;
    case 'LambdaExpression': return `(${n.params.map(p => p.name).join(',')} -> ${paren(n.body)})`;
  }
  return `<${n.type}>`;
};
const TREES = [
  ['b = a[0] > 1 ? 2 : 3', '(b = ((a[0] > 1) ? 2 : 3))'],
  ['a ? b : c ? d : e', '(a ? b : (c ? d : e))'],
  ['a = b = c', '(a = (b = c))'],
  ['a += b -= c', '(a += (b -= c))'],
  ['c ? a = 1 : b', '(c ? (a = 1) : b)'],
  ['a = b ? c : d', '(a = (b ? c : d))'],
  ['-a++', '(-(a++))'],
  ['-a * b', '((-a) * b)'],
  ['!a == b', '((!a) == b)'],
  ['(int) a + b', '(((int) a) + b)'],
  ['(int) -a', '((int) (-a))'],
  ['a - b - c', '((a - b) - c)'],
  ['a << b + c', '(a << (b + c))'],
  ['a & b == c', '(a & (b == c))'],
  ['a ^ b | c & d', '((a ^ b) | (c & d))'],
  ['a || b && c', '(a || (b && c))'],
  ['a < b == c < d', '((a < b) == (c < d))'],
  ['o instanceof String && b', '((o instanceof String) && b)'],
  ['++a * b--', '((++a) * (b--))'],
  ['a[i] = b[j] + 1', '(a[i] = (b[j] + 1))'],
  ['s -> s.length() > 3 ? 1 : 0', '(s -> ((s.length() > 3) ? 1 : 0))'],
  ['f(a = b, c)', 'f((a = b), c)'],
];
for (const [src, want] of TREES) {
  test(`式の木：${src} は ${want} と読む`, () => {
    const ast = parse(`public class Main { static void f() { x = ${src}; } }`);
    const e = ast.body[0].body.body[0].value.body.body[0].expression;
    assert.equal(paren(e.right), want);
  });
}

test('型引数の閉じかっこ：>> は、型引数を 2 つ閉じるときだけ分け、位置は元のソースに戻す（台帳 XR-069）', () => {
  const src = 'new HashMap<A, List<B>>() + x';
  const s = splitGenericClosers(src);
  assert.equal(s.src, 'new HashMap<A, List<B> >() + x');
  assert.deepEqual([s.src.indexOf('('), s.src.indexOf('+')].map(s.back), [src.indexOf('('), src.indexOf('+')]);
  // シフト・比較・文字列の中は、そのまま
  for (const t of ['a >> b', 'x < y && z >> w', 'A < b >> 2', '"List<List<A>>"']) assert.equal(splitGenericClosers(t).src, t);
});
