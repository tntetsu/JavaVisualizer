/**
 * parse.js — Java のソース → AST（Phase 0 スパイク）
 *
 * Lezer（@lezer/java）の構文木を、JSInterpreter・PyVisualizer と同じ流儀の AST（type 付きのプレーンオブジェクト）に変換する。
 * 意味が同じ構文は ESTree（JS）のノード型名を使い、Java 固有の構文には新しい型を足す（ADR-003）。
 *
 * 位置は JSInterpreter に合わせる：loc = {line（1 始まり）, column（1 始まり）}、
 * end = {line, column（0 始まりの終端の直後 = 1 始まりの最後の文字）}。
 * end は式にだけ付け、文には付けない（PyVisualizer の ADR-008：文に付けると、文全体がオレンジになる）。
 *
 * 型は文字列で表す（'int'・'double'・'String'・'int[]'・'Point'）。ジェネリクスの型引数は型の文字列に残す
 * （ArrayList<Integer> → 'ArrayList<Integer>'。ADR-007）。自作の総称クラス・メソッドの型パラメータは typeParams（ADR-015）。var は 'var'。
 */
import { parser } from '@lezer/java';
import { isBlank, stripLeading, stripTrailing } from './strings.js';
import { registerEnglish, whatToEnglish } from './messages-en.js';

/** 構文エラー（コンパイルエラーのうち、構文の誤り）。message は日本語の説明、javac は本物の javac の文面 */
export class JavaSyntaxError extends Error {
  /**
   * @param {string} message 日本語の説明
   * @param {string|null} javac 本物の javac の文面（英語表示で使う。ADR-006）
   * @param {string} [english] 英語の本文（javac の文面がないとき。まだ対応していない構文）
   */
  constructor(message, line, column, javac = null, english = null) {
    super(`構文エラー（${line}行目）: ${message}`);
    registerEnglish(this.message, `Syntax error (line ${line}): ${javac ?? english ?? message}`);
    this.name = 'SyntaxError';
    this.line = line;
    this.column = column;
    this.loc = { line, column };
    this.javac = javac;
    this.english = english;   // 英語の本文（ライブラリが表を引かずに英語を作る。ADR-017 決定 3）
  }
}

export class JavaUnsupportedError extends JavaSyntaxError {
  constructor(what, line, column) {
    super(`${what} はまだ対応していません`, line, column, null, `${whatToEnglish(what)} ${/s$|\)$/.test(whatToEnglish(what)) ? 'are' : 'is'} not supported yet`);
  }
}

// ── 位置 ──────────────────────────────────────────────────────────────────────

function makePosMapper(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const lineOf = (off) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= off) lo = mid; else hi = mid - 1;
    }
    return lo;
  };
  return {
    loc(off) { const l = lineOf(off); return { line: l + 1, column: off - starts[l] + 1 }; },
    end(off) { const l = lineOf(Math.max(0, off - 1)); return { line: l + 1, column: off - starts[l] }; },
    line: (off) => lineOf(off) + 1,
  };
}

// ── 構文エラーの説明 ─────────────────────────────────────────────────────────

/** off の直前の、空白・コメントでない文字の位置 */
function prevSignificant(src, off) {
  let i = off - 1;
  for (;;) {
    while (i >= 0 && /\s/.test(src[i])) i--;
    // 行コメントの中なら、その行の // の手前へ
    const lineStart = src.lastIndexOf('\n', i) + 1;
    const slash = src.slice(lineStart, i + 1).indexOf('//');
    if (slash >= 0 && i >= 0) { i = lineStart + slash - 1; continue; }
    return i;
  }
}

/**
 * Lezer のエラーノード（最初の 1 つ）から、初学者向けの説明と javac の文面を選ぶ。
 * @returns {[string, number, string]} [説明, 行, javac の文面]
 */
function explainSyntaxError(src, err, pm) {
  const text = src.slice(err.from, err.to);
  const parent = err.parent ?? '';
  const lineOfPrev = pm.line(Math.max(0, prevSignificant(src, err.from)));
  const errLine = pm.line(err.from);
  if (text.startsWith('"')) return ['文字列の「"」が閉じていません', errLine, 'unclosed string literal'];
  if (text.startsWith("'") || parent === 'Identifier' && /'/.test(text)) {
    return ['文字（char）は「\'a\'」のように、\' \' の中に 1 文字だけ書きます（文字列は「"」で囲みます）', errLine, 'unclosed character literal'];
  }
  if (text === 'else') return ['対応する if のない else があります', errLine, "'else' without 'if'"];
  if (text === '}' && parent === 'Program') return ['「}」が多すぎます（括弧の対応を確かめてください）', errLine, 'class, interface, enum, or record expected'];
  if (err.from >= src.trimEnd().length) return ['「}」が足りません（括弧が閉じていません）', pm.line(src.trimEnd().length), 'reached end of file while parsing'];
  if (text === '==' && parent === 'VariableDeclarator') return ['変数に値を入れるときは「==」ではなく「=」を使います', errLine, "';' expected"];
  if (parent === 'IfStatement' || parent === 'WhileStatement') {
    const kw = parent === 'IfStatement' ? 'if' : 'while';
    return [`${kw} の条件は「(」と「)」で囲みます`, errLine, "'(' expected"];
  }
  if (parent === 'ArgumentList') return ['「)」が足りません（括弧が閉じていません）', lineOfPrev, "')' or ',' expected"];
  if (parent === 'ParenthesizedExpression') return ['「)」が足りません（括弧が閉じていません）', lineOfPrev, "')' expected"];
  if (err.from === err.to && /^(LocalVariableDeclaration|ExpressionStatement|ReturnStatement|BreakStatement|ContinueStatement|ThrowStatement|FieldDeclaration|DoStatement)$/.test(parent)) {
    return ['文の終わりに「;」がありません', lineOfPrev, "';' expected"];
  }
  if (parent === 'ForStatement' || parent === 'ForSpec') return ['for の書き方が正しくありません（for (初期化; 条件; 更新) の形にします）', errLine, "'(' expected"];
  return [`ここに書かれたもの${text ? `「${text.trim().slice(0, 20)}」` : ''}を読み取れません`, err.from === err.to ? lineOfPrev : errLine, 'illegal start of expression'];
}

// ── 変換 ──────────────────────────────────────────────────────────────────────

/** end を付けないノード型（文と宣言。ADR-008） */
const STATEMENT_TYPES = new Set([
  'Program', 'YieldStatement', 'ClassDeclaration', 'FieldDeclaration', 'InitializerBlock', 'MethodDefinition', 'BlockStatement', 'VariableDeclaration',
  'ExpressionStatement', 'IfStatement', 'WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForOfStatement',
  'SwitchStatement', 'SwitchCase', 'BreakStatement', 'ContinueStatement', 'ReturnStatement', 'ThrowStatement',
  'TryStatement', 'CatchClause', 'EmptyStatement', 'SynchronizedStatement',
]);

const ESCAPES = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', s: ' ', '"': '"', "'": "'", '\\': '\\' };

/** 文字列・文字のリテラルの中身（引用符の内側）のエスケープを解く */
function unescape(body) {
  return body.replace(/\\(u+[0-9a-fA-F]{4}|[0-7]{1,3}|.)/g, (m, e) => {
    if (e[0] === 'u') return String.fromCharCode(parseInt(e.replace(/^u+/, ''), 16));
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    return ESCAPES[e] ?? e;
  });
}

/** テキストブロック（"""…"""）の中身：共通の字下げを取り除き、行末の空白を消す（JLS 3.10.6 の簡略版） */
function textBlockValue(raw) {
  const inner = raw.slice(3, -3).replace(/^[ \t]*\r?\n/, '');
  const lines = inner.split(/\r?\n/);
  const sig = lines.filter((l, i) => !isBlank(l) || i === lines.length - 1);
  const indent = Math.min(...sig.map(l => l.length - stripLeading(l).length));
  return unescape(lines.map(l => stripTrailing(l.slice(indent))).join('\n'));
}

/**
 * 入れ子の型引数の閉じかっこ（new HashMap<A, List<B>>()）を、@lezer/java はシフト演算子の >>・>>> として読んでしまう。
 * 型引数を閉じる > の間に空白を差し込んだ写しを作って読ませ、位置は back で元のソースに戻す（ハイライトの位置はずれない。
 * ADR-007、台帳 XR-069）。型引数かどうかは、> から前へ、型に書ける文字だけをたどって「型名<」が > の数だけあるかで決める
 * @returns {{ src: string, back: (off: number) => number }}
 */
export function splitGenericClosers(src) {
  const at = [];   // 空白を差し込む位置（元のソースの位置。小さい順）
  const b = src.includes('>>') ? blankLiterals(src) : '';
  for (const m of b.matchAll(/>>+/g)) {
    // 後ろがシフトの右の値（数・符号・文字）なら型引数ではない
    if (/^\s*[\d\-+~!'"=]/.test(b.slice(m.index + m[0].length))) continue;
    if (closesTypeArgs(b, m.index, m[0].length)) for (let k = 1; k < m[0].length; k++) at.push(m.index + k);
  }
  if (!at.length) return { src, back: (off) => off };
  let out = '', from = 0;
  for (const p of at) { out += `${src.slice(from, p)} `; from = p; }
  const inserted = at.map((p, k) => p + k);   // 差し込んだ空白の、写しの中での位置
  return {
    src: out + src.slice(from),
    back: (off) => {
      let lo = 0, hi = inserted.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (inserted[mid] < off) lo = mid + 1; else hi = mid; }
      return off - lo;
    },
  };
}

/** 位置 at から n 個並んだ > が、どれも型引数の閉じかっこか */
function closesTypeArgs(b, at, n) {
  let depth = n;
  for (let i = at - 1; i >= 0; i--) {
    const c = b[i];
    if (c === '>') { if (b[i - 1] === '-') return false; depth++; }
    else if (c === '<') {
      // < の前は型の名前（大文字で始まる）か、総称メソッドの型パラメータの始まり（static <T extends Comparable<T>> T max）
      const before = b.slice(Math.max(0, i - 200), i);
      const typeName = /(?:^|[^\w$])[A-Z][\w$]*\s*$/.test(before);
      const opener = /(?:^|[\s{};.])$/.test(before) && /^<\s*(?:[A-Z?]|int\b|long\b|double\b|char\b|boolean\b)/.test(b.slice(i, i + 12));
      if (!typeName && !opener) return false;
      if (--depth === 0) return true;
    } else if (c === '&' ? b[i - 1] === '&' || b[i + 1] === '&' : !/[\w$\s,.?[\]]/.test(c)) return false;
  }
  return false;
}

/**
 * モジュールの宣言（module-info.java）でだけ意味を持つ語（to・with・uses など。JLS 3.9 の制限付きの識別子）。
 * @lezer/java はこれらをどこでも予約語として読むので、int to = 3; が構文エラーになる（本物は変数の名前に使える）。
 * パーサーに渡すときだけ、先頭の文字を大文字にした同じ長さの名前に置き換える（To）。名前・リテラルの値は元のソースから
 * 切り出すので、利用者に見える名前は変わらない。モジュールの宣言は扱わない
 */
const MODULE_WORDS = /\b(?:to|with|uses|opens|exports|requires|transitive|provides)\b/g;
export const maskModuleWords = (src) => src.replace(MODULE_WORDS, (w) => w[0].toUpperCase() + w.slice(1));

/**
 * @lezer/java は Dog.class を式として読めない（int.class・Dog[].class は読める）ので、読む前に同じ長さの名前 Dog$class に置き換える（ADR-030）。
 * 名前は元のソースから切り出すので、文字列の中が置き換わっても困らない
 */
const maskClassLiterals = (src) => src.replace(/([\p{L}_$][\p{L}\p{N}_$]*)\.class(?![\p{L}\p{N}_$])/gu, (all, name) => (/^(int|long|double|float|char|boolean|byte|short|void)$/.test(name) ? all : `${name}$class`));

/** 文字列・文字・コメントの中身を空白にした写し（長さと改行の位置は同じ）。読む前の置き換えで、中身の語を拾わないため */
function blankLiterals(src) {
  const out = src.split('');
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  for (let i = 0; i < src.length;) {
    if (src.startsWith('//', i)) { const e = src.indexOf('\n', i); const end = e < 0 ? src.length : e; blank(i, end); i = end; continue; }
    if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2; blank(i, end); i = end; continue; }
    if (src.startsWith('"""', i)) { const e = src.indexOf('"""', i + 3); const end = e < 0 ? src.length : e + 3; blank(i + 3, end - 3); i = end; continue; }
    const q = src[i];
    if (q === '"' || q === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== q && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
      continue;
    }
    i++;
  }
  return out.join('');
}

/**
 * switch の型パターン（case Integer i ->・case String s when s.isEmpty() ->）と case null, default は、@lezer/java が読めない。
 * 読む前に「型 名前 when 条件」を同じ長さの名前（$…$）に置き換え、default を $…$ にする（位置は変わらない）。
 * 置き換えた所は patterns（始まりの位置 → 型・名前・条件の範囲）と nullDefaults（default の位置）に残す（ADR-020）
 */
export function maskSwitchPatterns(src) {
  const b = blankLiterals(src);
  const out = src.split('');
  const patterns = new Map();
  const nullDefaults = new Set();
  const fill = (a, e) => { for (let k = a; k < e; k++) out[k] = '$'; };
  const ID = '[A-Za-z_$][\\w$]*';
  const head = new RegExp(`\\bcase(\\s+)(${ID}(?:\\s*\\.\\s*${ID})*(?:\\s*<[^;{}()]*?>)?(?:\\s*\\[\\s*\\])*)\\s+(${ID})(?=\\s*(->|:|when\\b))`, 'g');
  for (const m of b.matchAll(head)) {
    if (m[3] === 'when') continue;
    const typeFrom = m.index + 4 + m[1].length;
    const nameTo = m.index + m[0].length;
    const nameFrom = nameTo - m[3].length;
    let end = nameTo;
    let guard = null;
    const w = b.slice(nameTo).match(/^\s*when\b/);
    if (w) {
      const gFrom = nameTo + w[0].length;
      // 条件の終わり：かっこの外の -> か、? と対にならない :
      let depth = 0, ternary = 0, k = gFrom;
      for (; k < b.length; k++) {
        const c = b[k];
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) { if (--depth < 0) break; }
        else if (depth === 0 && b.startsWith('->', k)) break;
        else if (depth === 0 && b.startsWith('::', k)) k++;
        else if (depth === 0 && c === '?') ternary++;
        else if (depth === 0 && c === ':') { if (ternary === 0) break; ternary--; }
        else if (depth === 0 && c === ';') break;
      }
      let gTo = k;
      while (gTo > gFrom && /\s/.test(b[gTo - 1])) gTo--;
      let gStart = gFrom;
      while (gStart < gTo && /\s/.test(b[gStart])) gStart++;
      guard = [gStart, gTo];
      end = gTo;
    }
    patterns.set(typeFrom, { type: src.slice(typeFrom, nameFrom).replace(/\s+/g, ''), typeTo: typeFrom + m[2].length, name: m[3], nameFrom, nameTo, guard });
    fill(typeFrom, end);
  }
  for (const m of b.matchAll(/\bcase\s+null\s*,\s*(default)\b/g)) {
    const at = m.index + m[0].length - 7;
    nullDefaults.add(at);
    fill(at, at + 7);
  }
  // レコードのパターン（case Point(int x, int y)・instanceof Point(var x, var y)）は、まだ扱わない
  const rp = /\b(?:case|instanceof)\s+([A-Z][\w$]*(?:\s*\.\s*[A-Z][\w$]*)*\s*)\(/.exec(b);
  const recordPattern = rp ? rp.index + rp[0].length - 1 - rp[1].length : null;
  return { masked: out.join(''), patterns, nullDefaults, recordPattern };
}

/**
 * Java のソースを AST に変換する。
 * @param {string} source
 * @returns {object} Program
 * @throws {JavaSyntaxError}
 */
export function parse(source) {
  const { src, back } = splitGenericClosers(source);   // ここから先の位置は写し（src）のもの。外に出すときに back で戻す
  const sw = maskSwitchPatterns(src);
  const tree = parser.parse(maskClassLiterals(maskModuleWords(sw.masked)));
  const pm0 = makePosMapper(source);
  const pm = { loc: (o) => pm0.loc(back(o)), end: (o) => pm0.end(back(o)), line: (o) => pm0.line(back(o)) };
  if (sw.recordPattern !== null) {
    const p = pm.loc(sw.recordPattern);
    throw new JavaUnsupportedError('レコードのパターン（case 型(…)）', p.line, p.column);
  }
  let firstErr = null;
  tree.iterate({ enter(n) {
    if (firstErr) return false;
    if (n.type.isError) { firstErr = { from: n.from, to: n.to, parent: n.node.parent?.name }; return false; }
    return undefined;
  } });
  if (firstErr) {
    const [msg, line, javac] = explainSyntaxError(src, firstErr, pm);
    throw new JavaSyntaxError(msg, line, 1, javac);
  }

  const text = (n) => source.slice(back(n.from), back(n.to));
  const range = (n) => [back(n.from), back(n.to)];
  const kids = (n) => {
    const out = [];
    for (let c = n.firstChild; c; c = c.nextSibling) if (c.name !== 'LineComment' && c.name !== 'BlockComment') out.push(c);
    return out;
  };
  const child = (n, ...names) => kids(n).find(c => names.includes(c.name)) ?? null;
  const children = (n, ...names) => kids(n).filter(c => names.includes(c.name));
  const mk = (type, n, props) => ({
    type, ...props, loc: pm.loc(n.from), end: STATEMENT_TYPES.has(type) ? null : pm.end(n.to), range: range(n),
  });
  const unsupported = (what, n) => { const p = pm.loc(n.from); throw new JavaUnsupportedError(what, p.line, p.column); };
  const qualifiedImports = [];   // 完全な名前で書いた java.util などのクラス（import したものとして数える）
  const bareNested = [];   // import なしで書いた SimpleEntry など（自作のクラスでなければ誤り。静的な検査が調べる。ADR-039）

  // ── 型 ──
  /** 型のノード → 型の文字列 */
  /**
   * AbstractMap.SimpleEntry・AbstractMap.SimpleImmutableEntry の型の名前なら、その名前（ADR-039）。
   * import java.util.AbstractMap.SimpleEntry; と書いてあれば、SimpleEntry だけでも
   */
  function simpleEntryOf(n) {
    const t = text(n).replace(/\s+/g, '');
    const m = /^(?:(java\.util\.)?AbstractMap\.)?(SimpleEntry|SimpleImmutableEntry)$/.exec(t);
    if (!m) return null;
    if (t === m[2] && !new RegExp(`import\\s+java\\.util\\.AbstractMap\\.(${m[2]}|\\*)\\s*;`).test(source)) { bareNested.push({ name: t, loc: pm.loc(n.from) }); return null; }
    qualifiedImports.push(`import java.util.AbstractMap.${m[2]};`);   // 静的な検査への印：この名前は AbstractMap の中のクラスとして書いてある
    return { name: m[2], qualified: !!m[1] || t === m[2] };
  }
  function typeOf(n) {
    switch (n.name) {
      case 'TypeName': return simpleEntryOf(n)?.name ?? text(n);
      case 'PrimitiveType': return text(n);
      case 'var': return 'var';
      case 'void': return 'void';
      case 'ScopedTypeName': {
        qualifiedClass(n);
        const last = text(n).replace(/\s+/g, '').split('.').pop();
        return simpleEntryOf(n)?.name ?? last;   // AbstractMap.SimpleEntry<K,V> の型の名前は SimpleEntry<K,V>（Map.Entry<K,V> の下の型。ADR-039）
      }
      case 'GenericType': {
        // ArrayList<Integer> → 'ArrayList<Integer>'、ArrayList<> → 'ArrayList<>'（型引数は静的な検査で使う。ADR-007）
        const [base, targs] = kids(n);
        const list = targs ? kids(targs).filter(c => c.name !== '<' && c.name !== '>' && c.name !== ',') : [];
        return `${typeOf(base)}<${list.map(typeOf).join(',')}>`;
      }
      case 'Wildcard': {
        // ? ・ ? extends Number ・ ? super Integer（ADR-026）
        const [kw, bound] = kids(n);
        return kw ? `? ${kw.name} ${typeOf(bound)}` : '?';
      }
      case 'ArrayType': {
        const [base, ...dims] = kids(n);
        return typeOf(base) + '[]'.repeat(dims.filter(d => d.name === 'Dimension').length);
      }
    }
    return unsupported(`型「${text(n)}」`, n);
  }
  /** 型パターンの型の文字列（読む前に置き換えたので木がない）。Map.Entry などの修飾は最後の名前にする（typeOf と同じ） */
  function typeOfText(t, n) {
    // case List<?> l は、ワイルドカードの型引数を外した型として扱う（パターンでよく書く形）
    if (/^[^<]*<\?>(\[\])*$/.test(t)) t = t.replace('<?>', '');
    if (t.includes('?')) unsupported('ワイルドカード（?）の型引数', n);
    return t.replace(/^(?:[A-Za-z_$][\w$]*\.)+/, '');
  }
  const TYPE_NODES = ['PrimitiveType', 'TypeName', 'ScopedTypeName', 'GenericType', 'ArrayType', 'var', 'void'];
  const typeChild = (n) => child(n, ...TYPE_NODES);
  const modifiers = (n) => {
    const m = child(n, 'Modifiers');
    return m ? kids(m).map(text) : [];
  };
  /** 宣言 node に、書いてある @Override の位置（javac の誤りの行）を持たせる。トレースには出ない（ADR-029） */
  const withOverride = (n, node) => {
    const m = child(n, 'Modifiers');
    const a = m && kids(m).find(c => /^@\s*(java\.lang\.)?Override$/.test(text(c)));
    if (a) Object.defineProperty(node, 'overrideLoc', { value: pm.loc(a.from), enumerable: false });
    return node;
  };

  /**
   * 型パラメータの並び（<T>・<K, V>・<T extends Comparable<T>>）→ [{ name, bound }]（境界がなければ bound は null。ADR-015）。
   * 境界を & で 2 つ以上書く形は、まだ対応しない
   */
  function typeParams(n) {
    const tp = child(n, 'TypeParameters');
    if (!tp) return [];
    return children(tp, 'TypeParameter').map(p => {
      const b = child(p, 'TypeBound');
      const bounds = b ? kids(b).filter(c => c.name !== 'extends' && c.name !== 'BitOp' && c.name !== '&') : [];
      if (bounds.length > 1) unsupported('型パラメータの複数の境界（&）', b);
      return { name: text(child(p, 'Definition')), bound: bounds.length ? typeOf(bounds[0]) : null };
    });
  }
  /** 型引数の並び（Main.<Integer>max(…) の <Integer>）→ 型の文字列の配列 */
  const typeArgList = (ta) => kids(ta).filter(c => c.name !== '<' && c.name !== '>' && c.name !== ',').map(c => {
    if (c.name === 'Wildcard') unsupported('ワイルドカード（?）の型引数', c);   // Main.<?>m() は Java でも書けない
    return typeOf(c);
  });

  // ── 宣言 ──
  function declarator(d, baseType) {
    const def = child(d, 'Definition');
    const dims = children(d, 'Dimension').length;   // int a[] の形
    const initNode = kids(d).find(c => c.name !== 'Definition' && c.name !== 'AssignOp' && c.name !== 'Dimension');
    const varType = baseType + '[]'.repeat(dims);
    return mk('VariableDeclarator', d, {
      id: mk('Identifier', def, { name: text(def) }),
      varType,
      init: initNode ? (initNode.name === 'ArrayInitializer' ? arrayInit(initNode, varType) : expr(initNode)) : null,
    });
  }

  function localVarDecl(n) {
    const mods = modifiers(n);
    const t = typeOf(typeChild(n));
    return mk('VariableDeclaration', n, {
      kind: mods.includes('final') ? 'const' : 'let',
      varType: t,
      declarations: children(n, 'VariableDeclarator').map(d => declarator(d, t)),
    });
  }

  /** 名前の後ろに書いた []（String args[]・int board[][]）の分の型の続き */
  const dimsOf = (n) => '[]'.repeat(children(n, 'Dimension').length);

  /** 引数の並び。最後の T... xs（可変長引数）は T[] xs にして、varargs の印を付ける（ADR-020） */
  function params(fp) {
    const ps = children(fp, 'FormalParameter', 'SpreadParameter');
    const bad = ps.slice(0, -1).find(p => p.name === 'SpreadParameter');
    if (bad) throw new JavaSyntaxError('可変長引数（型... 名前）は、引数の並びの最後にだけ書けます', pm.loc(bad.from).line, 1, 'varargs parameter must be the last parameter');
    return ps.map(p => {
      const def = child(p, 'Definition') ?? child(child(p, 'VariableDeclarator'), 'Definition');
      const spread = p.name === 'SpreadParameter';
      return mk('Identifier', def, { name: text(def), varType: typeOf(typeChild(p)) + (spread ? '[]' : '') + dimsOf(p), ...(spread ? { varargs: true } : {}), ...(modifiers(p).includes('final') ? { final: true } : {}) });
    });
  }

  /**
   * クラス・インターフェース・enum の宣言（ADR-008）。クラスの中の型（入れ子の型）は static の入れ子として扱い、
   * nested に集めて、プログラムの直下の型と同じ並びに置く（outer に外側の型の名前）
   * @param {object} n Lezer のノード
   * @param {object[]} nested 入れ子の型を集める配列
   * @param {string|null} outer 外側の型の名前
   */
  /** いま読んでいるクラス（外側から順）。{ name, binary：本物のクラスファイルの名前, nested：入れ子の型の置き場, count：匿名クラスの数, tps：今いる所で使える型パラメータ（匿名クラスが受け継ぐ） }（ADR-028） */
  const classStack = [];

  /**
   * クラスの宣言。匿名クラス（new 型(…) { … }）は anon に { name, typeNode, type } を渡し、n は new の式の本体（ClassBody）の親（ADR-028）
   */
  function classDecl(n, nested, outer = null, anon = null, local = null) {
    const up = classStack[classStack.length - 1];
    const name = anon ? anon.name : text(child(n, 'Definition'));
    classStack.push({ name, binary: anon ? anon.name : local ? local.binary : up ? `${up.binary}$${name}` : name, nested, count: 0, tps: anon || (local && !local.isStatic) ? up.tps : [] });
    try { return classDecl1(n, nested, outer, anon, local); } finally { classStack.pop(); }
  }
  function classDecl1(n, nested, outer, anon, local) {
    const isRecord = n.name === 'RecordDeclaration';
    if (isRecord && child(n, 'TypeParameters')) unsupported('ジェネリクスのレコード', n);
    const kind = anon ? 'class' : { ClassDeclaration: 'class', InterfaceDeclaration: 'interface', EnumDeclaration: 'enum', RecordDeclaration: 'class' }[n.name];
    if (!kind) return unsupported(n.name, n);
    const id = anon ? anon.typeNode : child(n, 'Definition');
    const name = anon ? anon.name : text(id);
    const sup = child(n, 'Superclass');
    // 自作の総称クラス（class Box<T>。ADR-015）と総称のインターフェース（interface Box<T>。ADR-025）
    const tparams = anon ? [] : typeParams(n);
    const here = classStack[classStack.length - 1], outerTps = here.tps, classTps = [...outerTps, ...tparams];
    here.tps = classTps;
    // implements（クラス・enum）と、インターフェースの extends
    const ifaceList = child(n, 'SuperInterfaces', 'ExtendsInterfaces');
    const interfaces = ifaceList ? kids(child(ifaceList, 'InterfaceTypeList')).filter(c => c.name !== ',').map(typeOf) : [];
    const body = child(n, 'ClassBody', 'InterfaceBody', 'EnumBody', 'RecordBody');
    // record の成分（record Point(int x, int y) の x・y。ADR-020）
    const components = isRecord ? children(child(n, 'RecordHeader'), 'RecordComponent').map(c => {
      const def = child(c, 'Definition');
      return { name: text(def), type: typeOf(typeChild(c)), def, node: c };
    }) : null;
    const members = [];
    const constants = [];   // enum の定数
    const memberNodes = [];
    for (const m of kids(body)) {
      if (m.name === 'EnumBodyDeclarations') memberNodes.push(...kids(m));
      else memberNodes.push(m);
    }
    for (const m of memberNodes) {
      switch (m.name) {
        case '{': case '}': case ';': case ',': break;
        case 'EnumConstant': {
          if (child(m, 'ClassBody')) unsupported('本体のある enum の定数', m);
          const def = child(m, 'Definition');
          const al = child(m, 'ArgumentList');
          constants.push({ name: text(def), arguments: al ? args(al) : [], loc: pm.loc(m.from), end: pm.end(m.to) });
          break;
        }
        case 'FieldDeclaration': case 'ConstantDeclaration': {
          const mods = modifiers(m);
          const t = typeOf(typeChild(m));
          // インターフェースのフィールドは、書かなくても public static final
          const constant = m.name === 'ConstantDeclaration' || kind === 'interface';
          members.push(withOverride(m, mk('FieldDeclaration', m, {
            static: constant || mods.includes('static'), final: constant || mods.includes('final'), modifiers: mods, varType: t,
            declarations: children(m, 'VariableDeclarator').map(d => declarator(d, t)),
          })));
          break;
        }
        case 'CompactConstructorDeclaration': {
          // record のコンパクトなコンストラクタ（Point { … }）：引数は成分と同じ。本体のあとで成分をフィールドに入れる（ADR-020）
          const def = child(m, 'Definition');
          const bodyNode = child(m, 'Block');
          members.push(mk('MethodDefinition', m, {
            kind: 'constructor', static: false, abstract: false, modifiers: modifiers(m), typeParams: [], recordInit: true,
            key: mk('Identifier', def, { name: text(def) }), returnType: null, throws: [], bodyEnd: pm.loc(bodyNode.to - 1),
            value: mk('FunctionExpression', m, {
              id: mk('Identifier', def, { name: text(def) }),
              params: components.map(c => mk('Identifier', c.def, { name: c.name, varType: c.type })),
              body: block(bodyNode),
            }),
          }));
          break;
        }
        case 'MethodDeclaration': case 'ConstructorDeclaration': {
          const mods = modifiers(m);
          const ctor = m.name === 'ConstructorDeclaration';
          if (ctor && anon) {
            const p = pm.loc(m.from);
            throw new JavaSyntaxError('匿名クラスには名前がないので、コンストラクタは書けません（はじめの値は、フィールドの初期化子で入れます）', p.line, p.column, 'invalid method declaration; return type required');
          }
          // 総称メソッド（static <T> T max(T a, T b)。ADR-015）。総称のコンストラクタは、まだ対応しない
          const mtparams = typeParams(m);
          here.tps = [...classTps, ...mtparams];
          if (ctor && mtparams.length) unsupported('ジェネリクスのコンストラクタ', m);
          const def = child(m, 'Definition');
          const bodyNode = child(m, 'Block', 'ConstructorBody');
          // 本体のないメソッドは抽象メソッド（インターフェースのメソッドは、default・static でなければ抽象）
          const isAbstract = !bodyNode;
          if (isAbstract && !(mods.includes('abstract') || kind === 'interface')) unsupported('本体のないメソッド', m);
          members.push(withOverride(m, mk('MethodDefinition', m, {
            kind: ctor ? 'constructor' : 'method',
            static: mods.includes('static'), abstract: isAbstract, modifiers: mods, typeParams: mtparams,
            key: mk('Identifier', def, { name: text(def) }),
            returnType: ctor ? null : typeOf(typeChild(m)),
            throws: (() => { const t = child(m, 'Throws'); return t ? kids(t).filter(c => c.name !== 'throws' && c.name !== ',').map(typeOf) : []; })(),
            bodyEnd: bodyNode ? pm.loc(bodyNode.to - 1) : null,   // 閉じる } の位置（return の忘れの位置。javac と同じ）
            value: mk('FunctionExpression', m, {
              id: mk('Identifier', def, { name: text(def) }),
              params: params(child(m, 'FormalParameters')),
              body: bodyNode ? block(bodyNode) : null,
            }),
          })));
          here.tps = classTps;
          break;
        }
        case 'ClassDeclaration': case 'InterfaceDeclaration': case 'EnumDeclaration': case 'RecordDeclaration':
          if (anon) unsupported('匿名クラスの中のクラス', m);
          if (local) unsupported('メソッドの中のクラスの中のクラス', m);
          nested.push(classDecl(m, nested, name));
          break;
        // 初期化ブロック（static { … }・{ … }。ADR-035）：フィールドの初期化子と、書いた順に実行する
        case 'StaticInitializer': case 'Block':
          if (isRecord && m.name === 'Block') {
            const p = pm.loc(m.from);
            throw new JavaSyntaxError('record には、static のない初期化ブロックを書けません（はじめの値は、コンストラクタで決めます）', p.line, p.column, 'instance initializers not allowed in records');
          }
          members.push(mk('InitializerBlock', m, { static: m.name === 'StaticInitializer', body: block(m.name === 'Block' ? m : child(m, 'Block')) }));
          break;
        default: unsupported(m.name, m);
      }
    }
    const mods = anon ? [] : modifiers(n);
    if (isRecord) {
      // 成分は private final のフィールド。正準のコンストラクタを書いていなければ、引数を受け取ってフィールドに入れるだけのものを足す
      members.unshift(...components.map(c => mk('FieldDeclaration', c.node, {
        static: false, final: true, modifiers: ['private', 'final'], varType: c.type, recordComponent: true,
        declarations: [mk('VariableDeclarator', c.node, { id: mk('Identifier', c.def, { name: c.name }), varType: c.type, init: null })],
      })));
      const canonical = members.some(m => m.type === 'MethodDefinition' && m.kind === 'constructor'
        && m.value.params.map(p => p.varType).join(',') === components.map(c => c.type).join(','));
      if (!canonical) {
        const header = child(n, 'RecordHeader');
        members.push(mk('MethodDefinition', header, {
          kind: 'constructor', static: false, abstract: false, modifiers: ['public'], typeParams: [], recordInit: true, implicit: true,
          key: mk('Identifier', id, { name }), returnType: null, throws: [], bodyEnd: null,
          value: mk('FunctionExpression', header, {
            id: mk('Identifier', id, { name }),
            params: components.map(c => mk('Identifier', c.def, { name: c.name, varType: c.type })),
            body: mk('BlockStatement', header, { body: [] }),
          }),
        }));
      }
    }
    // 初期化ブロックのあるクラスにコンストラクタがなければ、引数なしのものを足す（本物の <init> と同じく、ブロックの変数を見せるフレームになる。ADR-035）
    if (!anon && members.some(m => m.type === 'InitializerBlock' && !m.static) && !members.some(m => m.type === 'MethodDefinition' && m.kind === 'constructor')) {
      members.push(mk('MethodDefinition', id, {
        kind: 'constructor', static: false, abstract: false, modifiers: [], typeParams: [], implicit: true,
        key: mk('Identifier', id, { name }), returnType: null, throws: [], bodyEnd: null,
        value: mk('FunctionExpression', id, { id: mk('Identifier', id, { name }), params: [], body: mk('BlockStatement', id, { body: [] }) }),
      }));
    }
    return withOverride(anon ? id : n, mk('ClassDeclaration', n, {
      id: mk('Identifier', id, { name }),
      kind, outer, typeParams: tparams,
      record: components ? components.map(c => ({ name: c.name, type: c.type })) : null,
      modifiers: isRecord ? [...new Set([...mods, 'static', 'final'])] : mods,
      abstract: kind === 'interface' || mods.includes('abstract'),
      superClass: sup ? mk('Identifier', kids(sup)[1], { name: typeOf(kids(sup)[1]) }) : null,
      interfaces,
      constants, ...(anon ? { anonymous: anon.type, scopeTypeParams: outerTps } : {}), ...(local ? { local, scopeTypeParams: outerTps } : {}),
      body: mk('ClassBody', body, { body: members }),
    }));
  }

  // ── 文 ──
  function block(n) {
    return mk('BlockStatement', n, { body: kids(n).filter(c => c.name !== '{' && c.name !== '}').map(stmt) });
  }
  /** ( 式 ) の中身 */
  const parenInner = (n) => expr(child(n, 'ParenthesizedExpression'));
  const bodyStmt = (n) => {
    const ks = kids(n);
    return stmt(ks[ks.length - 1]);
  };

  function stmt(n) {
    switch (n.name) {
      case 'Block': return block(n);
      case ';': return mk('EmptyStatement', n, {});
      case 'LocalVariableDeclaration': return localVarDecl(n);
      case 'ExpressionStatement': return mk('ExpressionStatement', n, { expression: expr(kids(n)[0]) });
      case 'ExplicitConstructorInvocation': {   // super(…) / this(…)
        const k = kids(n)[0];
        const callee = k.name === 'super' ? mk('Super', k, {}) : mk('ThisExpression', k, {});
        const call = mk('CallExpression', { from: n.from, to: child(n, 'ArgumentList').to }, { callee, arguments: args(child(n, 'ArgumentList')), constructorCall: true });
        return mk('ExpressionStatement', n, { expression: call });
      }
      case 'IfStatement': {
        const ks = kids(n);
        const elseIdx = ks.findIndex(c => c.name === 'else');
        const thenNode = ks[elseIdx >= 0 ? elseIdx - 1 : ks.length - 1];
        return mk('IfStatement', n, {
          test: parenInner(n), consequent: stmt(thenNode), alternate: elseIdx >= 0 ? stmt(ks[elseIdx + 1]) : null,
        });
      }
      case 'WhileStatement': return mk('WhileStatement', n, { test: parenInner(n), body: bodyStmt(n) });
      case 'DoStatement': {
        const ks = kids(n);
        return mk('DoWhileStatement', n, { body: stmt(ks[1]), test: parenInner(n) });
      }
      case 'ForStatement': {
        const spec = child(n, 'ForSpec');
        const parts = [[]];
        for (const c of kids(spec)) {
          if (c.name === '(' || c.name === ')') continue;
          if (c.name === 'LocalVariableDeclaration') { parts[0].push(c); parts.push([]); continue; }   // 宣言は ; を含む
          if (c.name === ';') { parts.push([]); continue; }
          if (c.name !== ',') parts[parts.length - 1].push(c);
        }
        const [initN = [], testN = [], updateN = []] = parts;
        const seq = (ns) => (ns.length === 0 ? null : ns.length === 1 ? expr(ns[0])
          : mk('SequenceExpression', { from: ns[0].from, to: ns[ns.length - 1].to }, { expressions: ns.map(expr) }));
        return mk('ForStatement', n, {
          init: initN.length && initN[0].name === 'LocalVariableDeclaration' ? localVarDecl(initN[0]) : seq(initN),
          test: seq(testN), update: seq(updateN), body: bodyStmt(n),
        });
      }
      case 'EnhancedForStatement': {
        const spec = child(n, 'ForSpec');
        const def = child(spec, 'Definition');
        const ks = kids(spec);
        const colon = ks.findIndex(c => c.name === ':');
        return mk('ForOfStatement', n, {
          left: mk('Identifier', def, { name: text(def) }),
          varType: typeOf(typeChild(spec)) + dimsOf(spec),
          final: modifiers(spec).includes('final'),
          right: expr(ks[colon + 1]),
          body: bodyStmt(n),
        });
      }
      case 'SwitchStatement': return switchNode(n, 'SwitchStatement');
      case 'BreakStatement': case 'ContinueStatement': {
        // break ラベル;・continue ラベル;（ADR-027）
        const lab = child(n, 'Identifier', 'Label');
        return mk(n.name, n, { label: lab ? text(lab) : null });
      }
      case 'ReturnStatement': {
        const e = kids(n).find(c => c.name !== 'return' && c.name !== ';');
        return mk('ReturnStatement', n, { argument: e ? expr(e) : null });
      }
      case 'ThrowStatement': return mk('ThrowStatement', n, { argument: expr(kids(n)[1]) });
      case 'TryStatement': case 'TryWithResourcesStatement': {
        // try (R r = …; s) の資源は、宣言（VariableDeclaration）か、すでにある変数・フィールドの式（ADR-020）
        const resources = n.name === 'TryStatement' ? undefined : children(child(n, 'ResourceSpecification'), 'Resource').map(r => {
          const def = child(r, 'Definition');
          // close() の呼び出しのイベントの位置（資源の変数の名前・式。ADR-020）
          const closeNode = (n) => ({ type: 'ResourceClose', loc: pm.loc(n.from), end: pm.end(n.to), range: range(n) });
          if (!def) return Object.assign(expr(kids(r)[0]), { closeNode: closeNode(kids(r)[0]) });
          const t = typeOf(typeChild(r));
          const initNode = kids(r).find(c => c.from > def.to && c.name !== 'AssignOp');
          return mk('VariableDeclaration', r, {
            kind: 'const', varType: t, resource: true, closeNode: closeNode(def),
            declarations: [mk('VariableDeclarator', r, { id: mk('Identifier', def, { name: text(def) }), varType: t, init: expr(initNode) })],
          });
        });
        const handlers = children(n, 'CatchClause').map(c => {
          const p = child(c, 'CatchFormalParameter');
          const def = child(p, 'Definition');
          const types = children(child(p, 'CatchType'), 'TypeName', 'ScopedTypeName').map(typeOf);
          return mk('CatchClause', c, {
            param: mk('Identifier', def, { name: text(def), ...(modifiers(p).includes('final') ? { final: true } : {}) }), types, body: block(child(c, 'Block')),
            head: { loc: pm.loc(c.from), end: pm.end(p.to) },
          });
        });
        const fin = child(n, 'FinallyClause');
        return mk('TryStatement', n, {
          ...(resources ? { resources } : {}),
          block: block(child(n, 'Block')), handlers, finalizer: fin ? block(child(fin, 'Block')) : null,
        });
      }
      // synchronized (式) { … }（ADR-023）。head は式までの範囲（「人」のステップの見出し）
      case 'SynchronizedStatement': {
        const p = child(n, 'ParenthesizedExpression');
        return mk('SynchronizedStatement', n, { object: expr(kids(p).find(c => c.name !== '(' && c.name !== ')')), body: block(child(n, 'Block')) });
      }
      case 'LabeledStatement': {
        // ラベル: 文（ADR-027）。新しいノードは作らず、中の文に列挙されない labels（外側のラベルから順）を持たせる
        // （トレースのノード型・画面は変わらない。評価器は labels を見て、そのラベルへの break・continue を受け止める）
        const lab = child(n, 'Label', 'Identifier');
        const body = stmt(kids(n).at(-1));
        const labels = [{ name: text(lab), loc: pm.loc(lab.from) }, ...(body.labels ?? [])];
        Object.defineProperty(body, 'labels', { value: labels, enumerable: false, configurable: true });
        return body;
      }
      case 'AssertStatement': return unsupported('assert 文', n);
      case 'YieldStatement': return mk('YieldStatement', n, { argument: expr(kids(n).find(c => c.name !== 'yield' && c.name !== ';')) });
      // メソッドの中のクラス（ADR-036）：宣言は入れ子のクラスと同じ所に置き、文には名前だけを残す
      case 'ClassDeclaration': case 'RecordDeclaration': case 'EnumDeclaration': case 'InterfaceDeclaration': {
        const encl = classStack[classStack.length - 1], name = text(child(n, 'Definition'));
        const bad = modifiers(n).find(m => /^(public|private|protected|static)$/.test(m));
        if (bad) {
          const p = pm.loc(n.from);
          throw new JavaSyntaxError(`メソッドの中のクラスには ${bad} を付けられません（使えるのは { } の中だけなので、付けずに書きます）`, p.line, p.column, 'illegal start of expression');
        }
        encl.locals ??= new Map();
        encl.locals.set(name, (encl.locals.get(name) ?? 0) + 1);
        // record・enum・interface は、書かなくても static（外側の変数・this を使えない）
        const local = { binary: `${encl.binary}$${encl.locals.get(name)}${name}`, isStatic: n.name !== 'ClassDeclaration', from: pm.loc(n.from), to: pm.loc(n.parent.to) };
        encl.nested.push(classDecl(n, encl.nested, encl.name, null, local));
        return mk('LocalClassDeclaration', n, { name });
      }
    }
    return unsupported(`文「${text(n).slice(0, 20)}」`, n);
  }

  /** switch（文・式）。従来の形（case 1:）と新しい形（case 1 ->）の両方を読む */
  /** case のラベルの値と型パターン（読む前に置き換えた所。maskSwitchPatterns。ADR-020） */
  function caseTests(label) {
    return kids(label).filter(k => k.name !== 'case' && k.name !== 'default' && k.name !== ',' && !sw.nullDefaults.has(k.from)).map(k => {
      const p = sw.patterns.get(k.from);
      if (!p) return expr(k);
      if (p.type === 'var') unsupported('case の var のパターン', k);
      const r = { from: k.from, to: p.guard ? p.guard[1] : p.nameTo };
      return mk('TypePattern', r, {
        varType: typeOfText(p.type, k),
        id: mk('Identifier', { from: p.nameFrom, to: p.nameTo }, { name: p.name }),
        guard: p.guard ? guardExpr(p.guard[0], p.guard[1]) : null,
      });
    });
  }

  /** when の条件の式：条件のほかを空白にしたソースを読み、同じ位置の式の木を変換する（位置は元のソースと同じ） */
  function guardExpr(from, to) {
    const pre = 'class $ { Object $ = (';
    if (from < pre.length) unsupported('この位置の when', { from });
    const g = parser.parse(pre + ' '.repeat(from - pre.length) + maskClassLiterals(maskModuleWords(src.slice(from, to))) + ');}');
    let found = null, bad = null;
    g.iterate({ enter(n) {
      if (n.type.isError && !bad) bad = n.from;
      if (!found && n.from === from && n.to === to && n.name !== 'ParenthesizedExpression') found = n.node;
    } });
    if (bad !== null || !found) {
      const p = pm.loc(bad ?? from);
      throw new JavaSyntaxError('when の後ろの条件を読み取れません', p.line, 1, 'illegal start of expression');
    }
    return expr(found);
  }

  function switchNode(n, type) {
    const sb = child(n, 'SwitchBlock');
    const cases = [];
    let arrow = false;
    let cur = null;
    for (const c of kids(sb)) {
      if (c.name === '{' || c.name === '}' || c.name === ':') continue;
      if (c.name === 'SwitchLabel') {
        const isDefault = !!child(c, 'default') || kids(c).some(k => sw.nullDefaults.has(k.from));
        const tests = caseTests(c);
        cur = mk('SwitchCase', c, { tests, default: isDefault, consequent: [], head: { loc: pm.loc(c.from), end: pm.end(c.to) } });
        cases.push(cur);
        continue;
      }
      if (c.name === 'SwitchRule') {
        arrow = true;
        const label = child(c, 'SwitchLabel');
        const isDefault = !!child(label, 'default') || kids(label).some(k => sw.nullDefaults.has(k.from));
        const tests = caseTests(label);
        const bodyN = kids(c).find(k => k.name !== 'SwitchLabel' && k.name !== '->' && k.name !== ';');
        // switch 式の「case 1 -> 10;」は値を出す式（YieldStatement と同じ扱い）。switch 文では式文
        let body;
        if (bodyN.name === 'Block' || bodyN.name === 'ThrowStatement') body = stmt(bodyN);
        else {
          const e = bodyN.name === 'ExpressionStatement' ? kids(bodyN)[0] : bodyN;
          body = type === 'SwitchExpression' ? mk('YieldStatement', bodyN, { argument: expr(e), implicit: true })
            : mk('ExpressionStatement', bodyN, { expression: expr(e) });
        }
        cases.push(mk('SwitchCase', c, { tests, default: isDefault, consequent: [body], head: { loc: pm.loc(label.from), end: pm.end(label.to) } }));
        continue;
      }
      if (!cur) unsupported('switch の書き方', c);
      cur.consequent.push(stmt(c));
    }
    return mk(type, n, { discriminant: parenInner(n), cases, arrow });
  }

  // ── 式 ──
  const args = (al) => kids(al).filter(c => c.name !== '(' && c.name !== ')' && c.name !== ',').map(expr);

  function arrayInit(n, varType) {
    const elemType = varType.endsWith('[]') ? varType.slice(0, -2) : 'Object';
    return mk('ArrayExpression', n, {
      elemType,
      elements: kids(n).filter(c => c.name !== '{' && c.name !== '}' && c.name !== ',')
        .map(c => (c.name === 'ArrayInitializer' ? arrayInit(c, elemType) : expr(c))),
    });
  }

  function literal(n) {
    const raw = text(n);
    switch (n.name) {
      case 'IntegerLiteral': {
        const isLong = /[lL]$/.test(raw);
        const digits = raw.replace(/[lL]$/, '').replace(/_/g, '');
        let big;
        if (/^0[xX]/.test(digits)) big = BigInt(digits);
        else if (/^0[bB]/.test(digits)) big = BigInt(digits);
        else if (/^0\d/.test(digits)) big = BigInt('0o' + digits.slice(1));
        else big = BigInt(digits);
        return mk('Literal', n, { jtype: isLong ? 'long' : 'int', value: big.toString(), decimal: /^[1-9]|^0$/.test(digits), raw });
      }
      case 'FloatingPointLiteral': {
        const isFloat = /[fF]$/.test(raw);
        if (/^0[xX]/.test(raw)) unsupported('16 進数の小数のリテラル', n);
        return mk('Literal', n, { jtype: isFloat ? 'float' : 'double', value: Number(raw.replace(/[fFdD]$/, '').replace(/_/g, '')), raw });
      }
      case 'BooleanLiteral': return mk('Literal', n, { jtype: 'boolean', value: raw === 'true', raw });
      case 'CharacterLiteral': {
        const v = unescape(raw.slice(1, -1));
        return mk('Literal', n, { jtype: 'char', value: v.charCodeAt(0), raw });
      }
      case 'StringLiteral': return mk('Literal', n, { jtype: 'String', value: unescape(raw.slice(1, -1)), raw });
      case 'TextBlock': return mk('Literal', n, { jtype: 'String', value: textBlockValue(raw), raw });
      case 'null': return mk('Literal', n, { jtype: 'null', value: null, raw });
    }
    return null;
  }

  /**
   * java.util.Arrays・java.lang.Math のような完全な名前を、クラス名の Identifier にまとめる（そうでなければ null）。
   * 完全な名前で書いたクラスは import が要らないので、import したものとして数える（qualifiedImports）
   */
  function qualifiedClass(n) {
    if (n.name !== 'FieldAccess' && n.name !== 'ScopedTypeName') return null;
    // java.util.function.Function・java.util.stream.Collectors も（ADR-010・011）
    const m = text(n).replace(/\s+/g, '').match(/^java\.([a-z]\w*(?:\.[a-z]\w*)*)\.([A-Z]\w*)$/);
    // java.util.Map.Entry・java.util.AbstractMap.SimpleEntry（クラスの中の型）は、外側のクラスを import したのと同じ（ADR-039）
    const nested = n.name === 'ScopedTypeName' && text(n).replace(/\s+/g, '').match(/^java\.util\.(Map|AbstractMap)\.[A-Z]\w*$/);
    if (nested) qualifiedImports.push(`import java.util.${nested[1]};`);
    if (!m) return null;
    qualifiedImports.push(`import java.${m[1]}.${m[2]};`);
    return mk('Identifier', n, { name: m[2], qualified: true });
  }

  /** クラスリテラル（Dog.class・int[].class・java.util.List.class）。型の名前を値に持つリテラル（ADR-030）。ほかの式なら null */
  function classLiteral(n) {
    if (n.name === 'ClassLiteral') return mk('Literal', n, { jtype: 'Class', value: typeOf(kids(n)[0]), raw: text(n) });
    if ((n.name !== 'Identifier' && n.name !== 'FieldAccess') || !/\.class$/.test(text(n))) return null;
    const t = text(n).replace(/\s+/g, '').slice(0, -'.class'.length);
    const m = t.match(/^java\.([a-z]\w*(?:\.[a-z]\w*)*)\.([A-Z]\w*)$/);
    if (m) qualifiedImports.push(`import java.${m[1]}.${m[2]};`);
    return mk('Literal', n, { jtype: 'Class', value: t.split('.').pop(), raw: text(n) });
  }

  function expr(n) {
    const lit = literal(n) ?? classLiteral(n);
    if (lit) return lit;
    const q = qualifiedClass(n);
    if (q) return q;
    const ks = kids(n);
    switch (n.name) {
      case 'Identifier': return mk('Identifier', n, { name: text(n) });
      case 'this': return mk('ThisExpression', n, {});
      case 'ParenthesizedExpression': {
        const inner = expr(ks[1]);
        return { ...inner, parenthesized: true };
      }
      case 'BinaryExpression': {
        const [l, op, r] = ks;
        const o = text(op);
        if (o === '&&' || o === '||') return mk('LogicalExpression', n, { operator: o, left: expr(l), right: expr(r) });
        return mk('BinaryExpression', n, { operator: o, left: expr(l), right: expr(r) });
      }
      case 'UnaryExpression': {
        const [op, a] = ks;
        // -2147483648・-9223372036854775808L は、符号まで含めて 1 つのリテラル（JLS 3.10.1）
        if (text(op) === '-' && a.name === 'IntegerLiteral') {
          const l = literal(a);
          if (l.decimal) return { ...l, value: (-BigInt(l.value)).toString(), raw: `-${l.raw}`, loc: pm.loc(n.from), end: pm.end(n.to), range: range(n) };
        }
        return mk('UnaryExpression', n, { operator: text(op), prefix: true, argument: expr(a) });
      }
      case 'UpdateExpression': {
        const prefix = ks[0].name === 'UpdateOp';
        const op = prefix ? ks[0] : ks[1];
        return mk('UpdateExpression', n, { operator: text(op), prefix, argument: expr(prefix ? ks[1] : ks[0]) });
      }
      case 'AssignmentExpression': {
        const [l, op, r] = ks;
        return mk('AssignmentExpression', n, { operator: text(op), left: expr(l), right: expr(r) });
      }
      case 'TernaryExpression': {
        const exprs = ks.filter(c => c.name !== 'LogicOp' && c.name !== ':');
        return mk('ConditionalExpression', n, { test: expr(exprs[0]), consequent: expr(exprs[1]), alternate: expr(exprs[2]) });
      }
      case 'MethodInvocation': {
        const nameNode = child(n, 'MethodName');
        const id = mk('Identifier', nameNode, { name: text(nameNode) });
        const dot = ks.findIndex(c => c.name === '.');
        let callee = id;
        if (dot > 0) {
          const objN = ks[dot - 1];
          const object = objN.name === 'super' ? mk('Super', objN, {}) : expr(objN);
          callee = mk('MemberExpression', { from: n.from, to: nameNode.to }, { object, property: id, computed: false });
        }
        // Main.<Integer>max(3, 5) の <Integer>（明示の型引数。ADR-015）
        const ta = child(n, 'TypeArguments');
        return mk('CallExpression', n, { callee, arguments: args(child(n, 'ArgumentList')), ...(ta ? { typeArguments: typeArgList(ta) } : {}) });
      }
      case 'FieldAccess': {
        const objN = ks[0];
        const prop = ks[ks.length - 1];
        // Main.this：外側のクラスのインスタンス（匿名クラスの中から。ADR-028）
        if (prop.name === 'this') return mk('ThisExpression', n, { qualifier: text(objN) });
        const object = objN.name === 'super' ? mk('Super', objN, {}) : expr(objN);
        return mk('MemberExpression', n, { object, property: mk('Identifier', prop, { name: text(prop) }), computed: false });
      }
      case 'ArrayAccess': {
        const [o, , i] = ks;
        return mk('MemberExpression', n, { object: expr(o), property: expr(i), computed: true });
      }
      case 'ObjectCreationExpression': {
        if (child(n, 'TypeArguments')) unsupported('型引数つきの new（new <T>…）', n);
        const t = typeChild(n);
        const full = typeOf(t);
        // callee はクラス名（型引数なし）。型引数つきの型は genericType に残す（new ArrayList<>() の <> は代入先から決まる）
        const al = child(n, 'ArgumentList');
        // new AbstractMap.SimpleEntry<>(k, v)：callee は SimpleEntry。完全な名前で書いたかの印を付ける（ADR-039）
        const se = simpleEntryOf(t.name === 'GenericType' ? kids(t)[0] : t);
        const node = mk('NewExpression', n, { callee: mk('Identifier', t, { name: se ? se.name : full.replace(/<.*$/, ''), ...(se?.qualified ? { qualified: true } : {}) }), genericType: full, arguments: args(al) });
        const bodyNode = child(n, 'ClassBody');
        if (!bodyNode) return node;
        // 匿名クラス（ADR-028）：クラスの宣言は入れ子のクラスと同じ所に置き、式には名前（Main$1）だけを持たせる。
        // 式の範囲は new 型(…) まで（本体まで含めると、作っただけで本体全体がオレンジになる）
        const encl = classStack[classStack.length - 1];
        const name = `${encl.binary}$${++encl.count}`;
        const decl = classDecl(n, encl.nested, encl.name, { name, typeNode: t, type: full });
        encl.nested.push(decl);
        Object.defineProperty(decl, 'site', { value: node, enumerable: false });   // 静的な検査が、コレクションを継ぐものを見分ける（ADR-036）
        return Object.assign(node, { anonymous: name, end: pm.end(al.to), range: [back(n.from), back(al.to)] });
      }
      case 'ArrayCreationExpression': {
        const base = typeOf(typeChild(n));
        const dimsN = children(n, 'Dimension');
        const sizes = dimsN.map(d => kids(d).find(c => c.name !== '[' && c.name !== ']')).filter(Boolean).map(expr);
        const totalType = base + '[]'.repeat(dimsN.length);
        const init = child(n, 'ArrayInitializer');
        return mk('NewArrayExpression', n, {
          elemType: totalType.slice(0, -2), dims: sizes, totalDims: dimsN.length,
          init: init ? arrayInit(init, totalType) : null,
        });
      }
      case 'ArrayInitializer': return unsupported('この場所の配列の初期化子 { … }', n);
      case 'CastExpression': {
        const t = typeChild(n);
        return mk('CastExpression', n, { targetType: typeOf(t), argument: expr(ks[ks.length - 1]) });
      }
      case 'InstanceofExpression': {
        const pat = child(n, 'TypePattern');
        if (pat) {
          // o instanceof String s（Java 16 以降）：当てはまれば s に入れる（ADR-008）
          const def = child(pat, 'Definition');
          return mk('InstanceofExpression', n, {
            expression: expr(ks[0]), targetType: typeOf(typeChild(pat)), binding: mk('Identifier', def, { name: text(def) }),
          });
        }
        return mk('InstanceofExpression', n, { expression: expr(ks[0]), targetType: typeOf(ks[2]) });
      }
      case 'SwitchExpression': return switchNode(n, 'SwitchExpression');
      case 'LambdaExpression': {
        // x -> …・(a, b) -> …・(int a, int b) -> { … }（ADR-010）。ESTree の ArrowFunctionExpression と同じ項目（params・body・expression）だが、型の名前は Java の LambdaExpression にする（画面の制御フローのビューが、変数に入れたアロー関数だけを別の関数として描くため）
        const head = ks[0], bodyN = ks[ks.length - 1];
        let ps;
        if (head.name === 'Definition') ps = [mk('Identifier', head, { name: text(head), varType: null })];
        else if (head.name === 'InferredParameters') ps = children(head, 'Definition').map(d => mk('Identifier', d, { name: text(d), varType: null }));
        else ps = params(head);
        const isBlock = bodyN.name === 'Block';
        return mk('LambdaExpression', n, {
          params: ps, body: isBlock ? block(bodyN) : expr(bodyN), expression: !isBlock, text: text(n).replace(/\s+/g, ' '),
        });
      }
      case 'MethodReference': {
        // Integer::sum・String::length・System.out::println・Main::isEven・Point::new（ADR-010）
        const [objN] = ks;
        const last = ks[ks.length - 1];
        const object = objN.name === 'TypeName' ? mk('Identifier', objN, { name: text(objN) }) : expr(objN);
        if (child(n, 'TypeArguments')) unsupported('型引数つきのメソッド参照', n);
        return mk('MethodReference', n, { object, name: last.name === 'new' ? 'new' : text(last), text: text(n).replace(/\s+/g, '') });
      }
    }
    return unsupported(`式「${text(n).slice(0, 20)}」`, n);
  }

  // ── プログラム ──
  const top = tree.topNode;
  const body = [];
  const imports = [], staticImports = [];
  for (const c of kids(top)) {
    if (c.name === 'ImportDeclaration') {
      imports.push(text(c));
      // import static java.lang.Math.max;・import static java.lang.Math.*;（ADR-035）
      const m = /^importstatic([\w.]+)\.(\w+)\.(\w+|\*);$/.exec(text(c).replace(/\s+/g, ''));
      if (m) staticImports.push({ pkg: m[1], owner: m[2], name: m[3], loc: pm.loc(c.from) });
      continue;
    }
    if (c.name === 'PackageDeclaration') continue;
    if (c.name === ';') continue;
    const nested = [];
    body.push(classDecl(c, nested));
    body.push(...nested);
  }
  // 名前で引くので、同じ名前のクラスがほかにあると区別できない（本物は Main$1Node・Main$2Node）
  for (const d of body) if (d.local && body.some(o => o !== d && o.id.name === d.id.name)) throw new JavaUnsupportedError('ほかのクラスと同じ名前の、メソッドの中のクラス', d.loc.line, d.loc.column);
  const program = { type: 'Program', body, imports: [...imports, ...qualifiedImports, ...staticImports.map(s => `import ${s.pkg}.${s.owner};`)], staticImports, loc: { line: 1, column: 1 }, end: null, range: [0, source.length] };
  return Object.defineProperty(program, 'bareNested', { value: bareNested, enumerable: false });
}
