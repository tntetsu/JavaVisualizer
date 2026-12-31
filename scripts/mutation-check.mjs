/**
 * mutation-check.mjs — わざと壊す確認（mutation）：テストが誤りを見つけられるかを、わざと壊して確かめる（docs/harness-plan.md 3.3 節。CppVisualizer の写し、Cpp-HAR-001・010・036）
 *
 * ミューテーションテストの考え方だが、壊し方は機械的に作らず、見張り続けたい誤りを人が選んで下の表に書く（docs/harness/README.md）
 *
 *   node scripts/mutation-check.mjs                   # ふだん：前に通ってから「壊すファイル・テストのファイル・壊し方」が変わった通りだけ
 *   node scripts/mutation-check.mjs --all             # 全部の通り（高々 1 日 1 回、人の手で。CI には載せない。台帳 XR-034）
 *   node scripts/mutation-check.mjs [名前の一部...]   # 名前にそれを含むものだけ
 *   node scripts/mutation-check.mjs --defer-alone     # 単独で流すテスト（lib/alone-tests.mjs）を使う通りを後回しにする（--alone はその通りだけ。npm run test:alone が使う。HAR-023）
 *   node scripts/mutation-check.mjs --status [ファイル...]   # 印の確かめ（commit-gate.py が使う）：ファイルに関わる通りのうち、まだ流していないもの
 *
 * 一時的な作業ツリー（HEAD に、今の作業中の変更を重ねたもの）で、ソースやハーネスを 1 か所ずつわざと壊し、
 * 対応するテストが**失敗する**ことを確かめる。失敗しなかった（見逃した）ものがあれば終了コード 1。
 * 壊し方を足すときは、下の MUTATIONS に足す（見逃したら、テストを直す）。
 * 本物の Java の結果（tests/.cache/。tests/tools/real-cache.js）は一時的な作業ツリーにも写すので、本物は流し直さない。
 * 壊し方は、Java の過去の失敗（Phase 0〜5 の報告書・コミット）と、ADR の決定と、写した hook・文書の約束から選んだ（20〜30 通り。
 * 網羅を目指さない。harness-plan.md 5 節）。
 * 作業ツリーを JAVAV_MUTATION_JOBS（既定は 4 と CPU の数の小さいほう）だけ作り、並べて流す（Cpp-HAR-034・HAR-015、台帳 XR-022）。
 *
 * 印（.harness/mutation.json）は通りごとに「壊し方＋壊すファイル＋テストのファイル」のハッシュを持つ（Cpp-HAR-036・HAR-017）。
 * テストが読むほかのファイル（tests/cases/ など）は見ない（利用者の決定。台帳 XR-034）。全部を流して見逃しがなかった日時は fullAt
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { stampDir } from './harness-stamp.mjs';
import { basename, dirname, join, resolve } from 'node:path';
import { overlayFiles } from './lib/worktree-overlay.mjs';
import { ALONE_TESTS } from './lib/alone-tests.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);

/** { name, file, from, to, test }：file の from（1 か所だけあること）を to に変えると、test が失敗するはず */
const MUTATIONS = [
  // 整数の演算（ADR-002 例 1。Java は int があふれ、割り算は 0 の向きに切り捨てる）
  { name: '演算：int の掛け算をあふれさせない', file: 'src/engine/interpreter.js',
    from: "      case '*': return Math.imul(x, y);", to: "      case '*': return x * y;", test: 'tests/oracle.test.js' },
  { name: '演算：int の割り算を負の向きに切り捨てる', file: 'src/engine/interpreter.js',
    from: 'return (x / y) | 0;', to: 'return Math.floor(x / y);', test: 'tests/oracle.test.js' },
  { name: '演算：Integer の == を、-128〜127 の外でも同じとする（ADR-007 例）', file: 'src/engine/interpreter.js',
    from: "    case 'Integer': case 'Short': case 'Byte': return a === b && a >= -128 && a <= 127;", to: "    case 'Integer': case 'Short': case 'Byte': return a === b;", test: 'tests/adr-examples.test.js' },

  // 本物との比較で見つけた食い違い（Phase 2 の報告書 3 節）
  { name: 'オーバーロード：引数の宣言の型でなく、中身の型で選ぶ（ADR-002 追記）', file: 'src/engine/interpreter.js',
    from: '  if (signature !== undefined) {\n    const m = cands.find(', to: '  if (false) {\n    const m = cands.find(', test: 'tests/oracle.test.js' },
  { name: '条件演算子：結果の型に変換しない（true ? 1 : 2.0 が 1 になる）', file: 'src/engine/check.js',
    from: '          return mark(promote(a, b));', to: '          return promote(a, b);', test: 'tests/oracle.test.js' },

  // 実行前に見つけるコンパイルエラー（Phase 2 の報告書 4 節、ADR-004 追記）
  { name: '検査：値を入れる前に使う変数を見逃す', file: 'src/engine/check.js',
    from: '    if (tracked.has(name) && da !== ALL && !da.has(name)) {', to: '    if (false) {', test: 'tests/oracle.test.js' },
  { name: '検査：到達できない文を見逃す', file: 'src/engine/check.js',
    from: '      if (i > 0 && !canComplete(list[i - 1])) {', to: '      if (false) {', test: 'tests/oracle.test.js' },
  { name: '検査：扱っていない検査例外を見逃す', file: 'src/engine/check.js',
    from: '    if (!t || !isCheckedException(t, classes)) return;', to: '    return;', test: 'tests/oracle.test.js' },
  { name: '検査：final の変数への再代入を見逃す', file: 'src/engine/check.js',
    from: '      if (fin) throw err(', to: '      if (false) throw err(', test: 'tests/oracle.test.js' },
  { name: 'エラーの英語：javac の文面を対にしない（ADR-006 例 2）', file: 'src/engine/check.js',
    from: "st.loc, 'unreachable statement');", to: 'st.loc);', test: 'tests/messages-en.test.js' },

  // 値の見せ方・ステップ（ADR-003・ADR-006・ADR-010）
  { name: 'トレース：型の名前（System・Math）も値として記録する（ADR-003 追記）', file: 'src/engine/interpreter.js',
    from: "  if (node.type === 'Identifier') return isTypeName(node, env, rt);\n  if (node.type === 'MemberExpression' && !node.computed && isTypeName(node.object, env, rt)) {",
    to: "  if (node.type === 'Identifier') return false;\n  if (node.type === 'MemberExpression' && !node.computed && isTypeName(node.object, env, rt)) {", test: 'tests/adr-examples.test.js' },
  { name: 'NullPointerException：何が null だったかを書かない（ADR-006 例 3）', file: 'src/engine/interpreter.js',
    from: '  const e = npe(loc, d ? `${action} because ${d.quoted ? `"${d.text}"` : d.text} is null` : action);', to: '  const e = npe(loc, action);', test: 'tests/npe.test.js' },
  { name: '色分け：コメントの規則を文字列より先に当てる（文字列の中の // がコメントになる。ADR-006 追記）', file: 'src/lang/java.js',
    from: String.raw`    { cls: 'tok-string',  re: /("""[\s\S]*?"""|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g },
    { cls: 'tok-comment', re: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g },`,
    to: String.raw`    { cls: 'tok-comment', re: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g },
    { cls: 'tok-string',  re: /("""[\s\S]*?"""|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g },`, test: 'tests/adr-examples.test.js' },
  { name: 'ラムダ式：forEach などがラムダ式を呼ぶ 1 回で「人」のステップが止まらない（ADR-010）', file: 'src/engine/java-debugger.js',
    from: "  call:       ['CallExpression', 'NewExpression', 'LambdaCall', 'ResourceClose', 'IteratorCall'],", to: "  call:       ['CallExpression', 'NewExpression', 'ResourceClose', 'IteratorCall'],", test: 'tests/adr-examples.test.js' },
  { name: '書式：printf の小数を HALF_UP でなく切り捨てで丸める', file: 'src/engine/builtins.js',
    from: "  const roundUp = fracDigits[prec] >= '5';", to: "  const roundUp = false;", test: 'tests/format.test.js' },
  { name: 'Random：nextInt(上限) で、偏りの出る値を捨てて取り直さない（本物と列が変わる。ADR-022）', file: 'src/engine/builtins.js',
    from: '        for (let u = r; ((u - (r = u % a) + m) | 0) < 0; u = next(31));', to: '        r %= a;', test: 'tests/random.test.js' },
  { name: 'flatMap：中のストリームを流し終える前に、次の外の要素へ進む（順序が本物と変わる。ADR-011 追記）', file: 'src/engine/streams.js',
    from: "        if (inner !== null) yield* take(inner)();", to: "        if (inner !== null) { const xs = [...take(inner)()]; yield* xs.reverse(); }", test: 'tests/adr-examples.test.js' },
  { name: 'Scanner：new Scanner(文字列) が、その文字列でなく入力欄を読む（ADR-005 追記）', file: 'src/engine/interpreter.js',
    from: "        if (isString(args[0])) return createScanner({ text: args[0].s.replace(/\\r\\n?/g, '\\n'), pos: 0 });", to: "", test: 'tests/oracle.test.js' },
  { name: 'Math.addExact など：あふれても例外にしない（台帳 XR-065）', file: 'src/engine/builtins.js',
    from: "if (BigInt.asIntN(long ? 64 : 32, r) !== r) throw", to: "if (false) throw", test: 'tests/oracle.test.js' },
  { name: 'Math：ラッパー型の引数の null を例外にしない', file: 'src/engine/check.js',
    from: "        ts.forEach((t, i) => markUnbox(n.arguments[i], t, form[i]));", to: "", test: 'tests/oracle.test.js' },
  { name: 'Math：floorMod(long, int) の結果を long にする（本物は int）', file: 'src/engine/check.js',
    from: "rets: ['int', 'int', 'long'] },", to: "rets: ['int', 'long', 'long'] },", test: 'tests/oracle.test.js' },
  { name: 'split：終わりの空の文字列を 1 つ残す（"   ".split("\\\\s") が長さ 1 になる。台帳 XR-069）', file: 'src/engine/strings.js',
    from: "while (out.length && out.at(-1) === '') out.pop();", to: "while (out.length > 1 && out.at(-1) === '') out.pop();", test: 'tests/oracle.test.js' },
  { name: '空白：NBSP も空白に数える（strip・isBlank。台帳 XR-069）', file: 'src/engine/strings.js',
    from: "const WS = '\\\\t-\\\\r", to: "const WS = '\\\\xa0\\\\t-\\\\r", test: 'tests/oracle.test.js' },
  { name: '型引数の閉じかっこ：>> のあとに空白がないと、シフトとして読む（台帳 XR-069）', file: 'src/engine/parse.js',
    from: "if (closesTypeArgs(b, m.index, m[0].length)) for", to: "if (b[m.index + m[0].length] === ' ' && closesTypeArgs(b, m.index, m[0].length)) for", test: 'tests/oracle.test.js' },
  { name: '配列の共変：int[] を Object[] に入れられる（台帳 XR-069）', file: 'src/engine/check.js',
    from: "return !isPrimitiveType(fe) && !isPrimitiveType(te) && assignable(fe, te, classes);", to: "return assignable(fe, te, classes);", test: 'tests/oracle.test.js' },
  { name: '配列の共変：違う型の要素を入れても ArrayStoreException にしない（台帳 XR-069）', file: 'src/engine/interpreter.js',
    from: "|| isPrimitiveType(e) || arrayElemFits(v, e, rt)) return;", to: "|| isPrimitiveType(e) || true) return;", test: 'tests/oracle.test.js' },
  { name: 'キャスト：Object の中の Integer を (double) で広げる（本物は ClassCastException。台帳 XR-069）', file: 'src/engine/interpreter.js',
    from: "if (node.unboxCast && v !== null", to: "if (false && v !== null", test: 'tests/oracle.test.js' },
  { name: 'Arrays.asList：配列のビューでなく写しにする（リストの set が配列に見えない。ADR-024）', file: 'src/engine/builtins.js',
    from: "        if (args.length === 1 && isArray(args[0]) && !isPrimitiveType(args[0].__jelem)) return makeAsList(args[0]);",
    to: "        if (args.length === 1 && isArray(args[0]) && !isPrimitiveType(args[0].__jelem)) return makeAsList(makeArray(args[0].__jelem, args[0]));", test: 'tests/adr-examples.test.js' },
  { name: 'Arrays.asList：remove(値) で、消すものがなくても UnsupportedOperationException にする（ADR-024）', file: 'src/engine/collections.js',
    from: "      if (list.some(x => ctx.equals(a0, x))) throw uoe('remove');", to: "      throw uoe('remove');", test: 'tests/oracle.test.js' },
  { name: '総称のインターフェース：受け手の型（Box<Integer>）を、メソッドを書いたインターフェースとして見ない（get() の T が Integer にならない。ADR-025）', file: 'src/engine/check.js',
    from: '    const asOwner = recv && recvCls && m.cls && recvCls !== m.cls ? superView(recvCls, m.cls, recv) : recv;', to: '    const asOwner = recv;', test: 'tests/adr-examples.test.js' },
  { name: '総称のインターフェース：ラムダ式の値で default メソッドを呼ぶと、ラムダ式の本体を呼ぶ（ADR-025）', file: 'src/engine/interpreter.js',
    from: '    const defs = iface ? findMethods(iface, name).filter(x => !x.static && x.body) : [];', to: '    const defs = [];', test: 'tests/adr-examples.test.js' },
  { name: 'ワイルドカード：? super Integer のリストに Integer を足せない（下限を見ない。ADR-026）', file: 'src/engine/check.js',
    from: "  if (isCap(to)) return from === 'null' || (!!captures.get(to).lower && assignable(from, captures.get(to).lower, classes));",
    to: "  if (isCap(to)) return from === 'null';", test: 'tests/adr-examples.test.js' },
  { name: 'ワイルドカード：? extends Number に List<String> も入る（境界を見ない。ADR-026）', file: 'src/engine/check.js',
    from: "  if (!w.kind) return true;", to: "  return true;", test: 'tests/oracle.test.js' },
  { name: 'ラベル：ラベルつきの break を、ラベルを見ずにいちばん内側のループで受け止める（ADR-027）', file: 'src/engine/interpreter.js',
    from: "  if (r instanceof BreakSignal) return !r.label || hasLabel(node, r.label) ? 'break' : r;", to: "  if (r instanceof BreakSignal) return 'break';", test: 'tests/adr-examples.test.js' },
  { name: 'ラベル：a: b: for の外側の a も、ループのラベルとして continue を許す（ADR-027）', file: 'src/engine/check.js',
    from: '      act = [...act, { name: l.name, loop: i === labels.length - 1 && LOOP_TYPES.test(n.type) }];', to: '      act = [...act, { name: l.name, loop: LOOP_TYPES.test(n.type) }];', test: 'tests/oracle.test.js' },
  { name: '匿名クラス：見出しに作るもとの型を添えない（Main$1 だけ。ADR-028）', file: 'src/engine/interpreter.js',
    from: "  obj.jtype = `${cls.name} (${tmap ? substType(node.objType, tmap) : node.objType})`;", to: "  obj.jtype = cls.name;", test: 'tests/adr-examples.test.js' },
  { name: '匿名クラス：とらえた変数を、使わないメソッドにも出す（ADR-028）', file: 'src/engine/interpreter.js',
    from: ": m.ownCaptures); if (names.length)", to: ": [...inner.captured.keys()]); if (names.length)", test: 'tests/adr-examples.test.js' },
  { name: '匿名クラス：囲むメソッドの型パラメータを受け継がない（new Comparator<T>() の compare が選べない。ADR-028）', file: 'src/engine/parse.js',
    from: 'anonymous: anon.type, scopeTypeParams: outerTps', to: 'anonymous: anon.type, scopeTypeParams: []', test: 'tests/oracle.test.js' },
  { name: '匿名クラス：値の入っていない外側の変数を使っても誤りにしない（ADR-028）', file: 'src/engine/check.js',
    from: 'of e.anonCaptures ?? []) use(', to: 'of []) use(', test: 'tests/oracle.test.js' },
  { name: 'インターフェースのメソッドの public の付け忘れを見逃す（ADR-028）', file: 'src/engine/check.js',
    from: "|| m.accessor || m.node.modifiers.includes('public')", to: "|| true", test: 'tests/oracle.test.js' },
  { name: '@Override：上に同じメソッドがなくても誤りにしない（ADR-029）', file: 'src/engine/check.js',
    from: '    if (overridesSomething(cls, m)) return;', to: '    return;', test: 'tests/adr-examples.test.js' },
  { name: '@Override：上のクラスの private のメソッドも、書き換えられるものに数える（ADR-029）', file: 'src/engine/check.js',
    from: "some(x => !x.static && !x.node?.modifiers?.includes('private') && fits(", to: "some(x => !x.static && fits(", test: 'tests/oracle.test.js' },
  { name: '二重定義：型引数だけが違う引数を、別の型と数える（ADR-029）', file: 'src/engine/check.js',
    from: "(m.erasedParamTypes ?? m.paramTypes).map(t => t.replace(/<.*>/, ''))", to: "m.paramTypes.map(t => t)", test: 'tests/oracle.test.js' },
  { name: 'getClass()：同じクラスでも、呼ぶたびに別の物を作る（== が false。ADR-029）', file: 'src/engine/interpreter.js',
    from: 'if (!rt.classValues.has(name)) {', to: 'if (true) {', test: 'tests/adr-examples.test.js' },
  { name: 'super.toString()：書き換えた toString() をまた呼ぶ（止まらない。ADR-029）', file: 'src/engine/interpreter.js',
    from: 'makeString(stringOf(obj, rt, true))', to: 'makeString(stringOf(obj, rt))', test: 'tests/oracle.test.js' },
  { name: 'クラスリテラル：getClass() の値と別の物にする（== が false。ADR-030）', file: 'src/engine/interpreter.js',
    from: "return classObject({ name: binaryTypeName(base, rt), simple: base,", to: "return classObject({ name: `${binaryTypeName(base, rt)} `, simple: base,", test: 'tests/adr-examples.test.js' },
  { name: 'synchronized (Main.class)：static synchronized のメソッドと別の鍵にする（ADR-030）', file: 'src/engine/interpreter.js',
    from: 'const key = o.lockKey ?? o;', to: 'const key = o;', test: 'tests/oracle.test.js' },
  { name: 'Objects.hash：計算の始まりを 1 でなく 0 にする（ADR-030）', file: 'src/engine/builtins.js',
    from: '.reduce((h, x) => (Math.imul(31, h) + ctx.hashCode(x)) | 0, 1)', to: '.reduce((h, x) => (Math.imul(31, h) + ctx.hashCode(x)) | 0, 0)', test: 'tests/adr-examples.test.js' },
  { name: 'ラムダ式の値：入れた先のインターフェースを見ずに、instanceof をいつも true にする（ADR-031）', file: 'src/engine/interpreter.js',
    from: 'return cls ? isSubtypeName(cls, t) : own === null || own === t;', to: 'return true;', test: 'tests/adr-examples.test.js' },
  { name: 'Iterable に入れたラムダ式：拡張 for で iterator() を呼ばない（ADR-031）', file: 'src/engine/interpreter.js',
    from: 'if (isLambda(coll) || (isJObject(coll)', to: 'if ((isJObject(coll)', test: 'tests/adr-examples.test.js' },
  { name: '型引数の推論：代入先の型を見ない（Comparator<String> c = rev();。ADR-032）', file: 'src/engine/check.js',
    from: "      markType(init, 'inferTarget', target0);", to: '', test: 'tests/adr-examples.test.js' },
  { name: '型引数の推論：List.of(1, 2) を List<Number> の引数に渡せない（ADR-032）', file: 'src/engine/check.js',
    from: "    const lib = a.callee.type === 'MemberExpression' && ", to: "    const lib = false && ", test: 'tests/adr-examples.test.js' },
  { name: '型パラメータの境界：T extends List<Integer> の値を List<Integer> として見ない（ADR-033）', file: 'src/engine/check.js',
    from: "    ot = boundView(ot);   // T extends List<Integer> の値は、List<Integer> として（ADR-033）", to: '', test: 'tests/adr-examples.test.js' },
  { name: '型パラメータの境界：<E, T extends Collection<E>> の E を決めない（ADR-033）', file: 'src/engine/check.js',
    from: "        for (const [k, v] of Object.entries(more)) found[k] ??= v;", to: '', test: 'tests/adr-examples.test.js' },
  { name: '未対応の知らせ：Java にあるメソッドを、書き間違いと言う（ADR-034）', file: 'src/engine/known-names.js',
    from: "  if (known) return [`${at}", to: "  if (false) return [`${at}", test: 'tests/adr-examples.test.js' },
  { name: '未対応の知らせ：継いだメソッド（e.printStackTrace()）を、書き間違いと言う（ADR-034）', file: 'src/engine/known-names.js',
    from: "  if (!owner) return null;", to: "  return null;", test: 'tests/adr-examples.test.js' },
  { name: '未対応の知らせ：Java にあるクラスを、書き間違いと言う（ADR-034）', file: 'src/engine/known-names.js',
    from: "  if (pkg) return [", to: "  if (false) return [", test: 'tests/adr-examples.test.js' },
  { name: '初期化：フィールドの初期化子が、同じ名前のコンストラクタの引数を読む（ADR-035）', file: 'src/engine/interpreter.js',
    from: "  fenv.hidden = new Set(ctx.method.params);", to: '', test: 'tests/adr-examples.test.js' },
  { name: '初期化：初期化ブロックを実行しない（ADR-035）', file: 'src/engine/interpreter.js',
    from: "      if (isStatic) yield runStaticBlock(cls, node, env, rt, depth, callDepth);", to: "      if (isStatic) continue;", test: 'tests/adr-examples.test.js' },
  { name: '初期化：static { } の外に記録を置かない（呼び出し木が main を見失う。ADR-035）', file: 'src/engine/interpreter.js',
    from: "  } finally { rt.recorder.popFrame(); }\n  rt.recorder.exit(tok, undefined);", to: "  } finally { rt.recorder.popFrame(); }", test: 'tests/adr-examples.test.js' },
  { name: '初期化：失敗したクラスを、もう一度使えてしまう（ADR-035）', file: 'src/engine/interpreter.js',
    from: "    if (exc) cls.initFailed = true;", to: '', test: 'tests/adr-examples.test.js' },
  { name: 'import static：自分のクラスのメソッドより、import した名前を先にする（ADR-035）', file: 'src/engine/check.js',
    from: "!n.constructorCall && !enclosing(ctx).some(at => findMethods(at.cls, c.name).length)", to: '!n.constructorCall', test: 'tests/adr-examples.test.js' },
  { name: 'メソッドの中のクラス：宣言した { } の外でも使えてしまう（ADR-036）', file: 'src/engine/check.js',
    from: "    if (before(loc, l.from) || before(l.to, loc)) {", to: "    if (false) {", test: 'tests/adr-examples.test.js' },
  { name: 'メソッドの中のクラス：宣言を通っても、外側の変数を写さない（ADR-036）', file: 'src/engine/interpreter.js',
    from: "if (node.type === 'LocalClassDeclaration') return declareLocalClass(rt.classes.get(node.name), env);", to: "if (node.type === 'LocalClassDeclaration') return undefined;", test: 'tests/adr-examples.test.js' },
  { name: '{{ … }}：add を、外側のクラスの同じ名前のメソッドと取り違える（ADR-036）', file: 'src/engine/check.js',
    from: "      if (at?.thisType) {", to: "      if (at?.thisType && !classes.get('Main')?.methods.has(c.name)) {", test: 'tests/adr-examples.test.js' },
  { name: '{{ … }}：呼び出しの箱を作らない（this と、入れた要素が見えない。ADR-036）', file: 'src/engine/interpreter.js',
    from: "  rt.recorder.pushFrame(frame, fenv);\n  try {\n    yield runFieldInits(cls, false, obj, fenv,", to: "  rt.recorder.pushFrame({ ...frame, name: 'x' }, fenv);\n  try {\n    yield runFieldInits(cls, false, obj, fenv,", test: 'tests/adr-examples.test.js' },
  { name: 'Arrays.sort：比べ方のない並べ替えで、自作の compareTo を呼ばない（ADR-036）', file: 'src/engine/builtins.js',
    from: ": (x, y) => ctx.natural(x, y);", to: ": (x, y) => num(x) - num(y);", test: 'tests/adr-examples.test.js' },
  { name: 'BigInteger：valueOf(5) が、呼ぶたびに別の物になる（ADR-037）', file: 'src/engine/bigint.js',
    from: "const valueOf = (x) => SMALL.get(x) ?? new JBigInteger(x);", to: "const valueOf = (x) => new JBigInteger(x);", test: 'tests/adr-examples.test.js' },
  { name: '==：基本型と、取り出せない参照型を比べても誤りにしない（ADR-037）', file: 'src/engine/check.js',
    from: "      if (!x || !y) {", to: "      if (false) {", test: 'tests/adr-examples.test.js' },
  { name: '==：無関係な型の組を比べても誤りにしない（ADR-037）', file: 'src/engine/check.js',
    from: "unrelated(a, b)) throw incomparable();", to: "false) throw incomparable();", test: 'tests/adr-examples.test.js' },
  { name: 'BigInteger：a.add(5) の文面を、多重定義のないメソッドのものにする（ADR-037）', file: 'src/engine/check.js',
    from: "m.params.length > 1 || m.overloaded", to: "m.params.length > 1", test: 'tests/adr-examples.test.js' },
  { name: '日付：1 月 31 日の 1 か月後を、月の最後の日にしない（ADR-038）', file: 'src/engine/time.js',
    from: "Math.min(d, monthLen(y, m)));", to: "d);", test: 'tests/adr-examples.test.js' },
  { name: '日付：うるう年でない年の 2 月 29 日を作れてしまう（ADR-038）', file: 'src/engine/time.js',
    from: "  if (d > monthLen(y, m)) throw dte(", to: "  if (false) throw dte(", test: 'tests/adr-examples.test.js' },
  { name: '日付：a から b までの月と日の差で、月の繰り下がりをしない（ADR-038）', file: 'src/engine/time.js',
    from: "  if (t > 0 && days < 0) {", to: "  if (false) {", test: 'tests/time.test.js' },
  { name: '日付：ofPattern でも、2 月 30 日を誤りにする（ADR-038）', file: 'src/engine/time.js',
    from: "date = strict ? dateOf(y, m, d) : clampDate(y, m, d);", to: "date = dateOf(y, m, d);", test: 'tests/time.test.js' },
  { name: '日付：値を 1 語でなく、箱として見せる（ADR-038）', file: 'src/lang/java.js',
    from: "v instanceof JString || isTime(v)", to: "v instanceof JString", test: 'tests/value-model.test.js' },
  { name: 'List.of(配列)：配列を 1 つの要素として入れる（ADR-038）', file: 'src/engine/values.js',
    from: "!isPrimitiveType(args[0].__jelem) ? [...args[0]] : args);", to: "false ? [...args[0]] : args);", test: 'tests/adr-examples.test.js' },
  { name: 'enum の case：書き間違えた定数を見逃す（ADR-038）', file: 'src/engine/check.js',
    from: "if (t.type === 'Identifier' && !constants.includes(t.name))", to: "if (false)", test: 'tests/adr-examples.test.js' },
  { name: 'SimpleEntry：SimpleImmutableEntry の値を書き換えられてしまう（ADR-039）', file: 'src/engine/maps.js',
    from: "if (kind === 'SimpleImmutableEntry') Object.defineProperty(e, '__immutable'", to: "if (false) Object.defineProperty(e, '__immutable'", test: 'tests/adr-examples.test.js' },
  { name: 'SimpleEntry：記録の写しで、組の種類の印を落とす（見出しが Map.Entry になる。ADR-039）', file: 'src/engine/values.js',
    from: "if (v && v.__type__ === 'JEntry' && v.__jentryKind !== undefined) {", to: "if (false) {", test: 'tests/adr-examples.test.js' },
  { name: 'SimpleEntry：import のない AbstractMap.SimpleEntry を通す（ADR-039）', file: 'src/engine/check.js',
    from: "if (!n.callee.qualified && !ast.imports.some(i => /^import\\s+java\\.util\\.(\\*|AbstractMap)\\s*;/.test(i.trim()))) {", to: "if (false) {", test: 'tests/adr-examples.test.js' },
  { name: 'Map.Entry.comparingByKey() を、書き間違いのように知らせる（ADR-034 例 7）', file: 'src/engine/check.js',
    from: "if (nested || imported) throw noMethod('Entry'", to: "if (false) throw noMethod('Entry'", test: 'tests/adr-examples.test.js' },
  { name: 'final：final の引数への代入を通す（0.1.22）', file: 'src/engine/check.js',
    from: "if (fin === 'param') throw err(", to: "if (false) throw err(", test: 'tests/oracle.test.js' },
  { name: 'final：拡張 for の final の変数への代入を通す（0.1.22）', file: 'src/engine/check.js',
    from: "if (s.final) inner.infoOf(s.left.name).final = 'loop';", to: "", test: 'tests/oracle.test.js' },
  { name: 'final：内側のループの中の代入の文面を、外のループのものにする（0.1.22）', file: 'src/engine/check.js',
    from: "at?.nested ? `variable ${name} might already have been assigned`", to: "false ? `variable ${name} might already have been assigned`", test: 'tests/oracle.test.js' },
  { name: 'SimpleEntry：SimpleImmutableEntry の値を SimpleEntry の変数に入れられてしまう（ADR-039 例 4）', file: 'src/engine/check.js',
    from: "SimpleEntry: ['Entry'], SimpleImmutableEntry: ['Entry'],", to: "SimpleEntry: ['Entry'], SimpleImmutableEntry: ['SimpleEntry', 'Entry'],", test: 'tests/adr-examples.test.js' },
  { name: 'SimpleEntry：instanceof AbstractMap.SimpleEntry が、どの組でも true になる（ADR-039 例 4）', file: 'src/engine/interpreter.js',
    from: "&& isEntry(v)) return v.__jentryKind === t;", to: "&& isEntry(v)) return true;", test: 'tests/adr-examples.test.js' },
  { name: 'キャプチャ：上限がラッパー型でない値（? extends Number）も計算できてしまう（0.1.22）', file: 'src/engine/check.js',
    from: "  return BOXES[v] ? v : t;\n}\n/** ラッパー型（と、上限が", to: "  return v;\n}\n/** ラッパー型（と、上限が", test: 'tests/oracle.test.js' },
  { name: 'キャプチャ：上限が Integer の値を計算できない（0.1.22）', file: 'src/engine/check.js',
    from: "const unboxType = (t) => unboxBox(boxView(t));", to: "const unboxType = (t) => unboxBox(t);", test: 'tests/oracle.test.js' },
  { name: '型引数の数：Map<String> を通す（0.1.23）', file: 'src/engine/check.js',
    from: "if (want !== null && want !== n) throw err(", to: "if (false) throw err(", test: 'tests/oracle.test.js' },
  { name: '型引数の数：String<Integer> を通す（0.1.23）', file: 'src/engine/check.js',
    from: "if (want === 0) throw err(", to: "if (false) throw err(", test: 'tests/oracle.test.js' },
  { name: 'switch：キャプチャの値の case の定数を通す（0.1.23）', file: 'src/engine/check.js',
    from: "if (!isCap(dt) && !tvars.has(dt)) return;", to: "return;", test: 'tests/oracle.test.js' },
  { name: 'SimpleEntry：ほかの所で AbstractMap.SimpleEntry と書いていれば、import なしの SimpleEntry を通す（0.1.23）', file: 'src/engine/check.js',
    from: "for (const b of ast.bareNested ?? []) {", to: "for (const b of []) {", test: 'tests/oracle.test.js' },
  { name: '文面：List.of(…) を ArrayList に入れたときに、推論の文面にしない（0.1.23）', file: 'src/engine/check.js',
    from: "if (gen && from && to && baseType(from) !== baseType(to)", to: "if (false && gen && from && to && baseType(from) !== baseType(to)", test: 'tests/oracle.test.js' },
  { name: '写し：ArrayList<String> に Integer のリストを写せてしまう（0.1.23）', file: 'src/engine/check.js',
    from: "if (h === null || wildOf(want[i]) || assignable(h, want[i], classes)) continue;", to: "continue;", test: 'tests/oracle.test.js' },
  { name: '写し：Map.of("p", 1, "q", 2.5) の写しを誤って止める（0.1.23）', file: 'src/engine/check.js',
    from: "if (h === 'Object' && n.arguments[0]?.type === 'CallExpression') continue;", to: "", test: 'tests/oracle.test.js' },
  { name: 'char の配列：new String(char[]) を、配列の名前（[C@…）にする（台帳 XR-082）', file: 'src/engine/interpreter.js',
    from: "if (isCharArray(args[0]) && (args.length === 1 || args.length === 3)) {", to: "if (false) {", test: 'tests/oracle.test.js' },
  { name: 'final：初期化子のない final に 2 回入れても通す（台帳 XR-082）', file: 'src/engine/check.js',
    from: "    if (pa.has(name)) {\n      throw err(`final の変数", to: "    if (false) {\n      throw err(`final の変数", test: 'tests/oracle.test.js' },
  { name: '文字列の変数が null のとき、+ を連結にしない（s + 1 は null1）', file: 'src/engine/interpreter.js',
    from: 'const r = node.concat ? concat(a, b, rt) : binop(', to: 'const r = binop(', test: 'tests/oracle.test.js' },
  { name: 'スレッド：動ける列を先入れ先出しでなく後ろから取る（ADR-023 ★1）', file: 'src/engine/threads.js',
    from: 'let next = this.queue.shift();', to: 'let next = this.queue.pop();', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：synchronized のメソッドで鍵を取らない（ADR-023）', file: 'src/engine/interpreter.js',
    from: 'if (lockKey) yield* rt.threads.lock(', to: 'if (false) yield* rt.threads.lock(', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：static フィールドへの書き込みを競合の候補として見ない（ADR-023 ★2）', file: 'src/engine/interpreter.js',
    from: 'set: (v) => { rt.threads.access(rt.global, key, true, loc, key); ', to: 'set: (v) => { ', test: 'tests/adr-examples.test.js' },
  { name: 'Random：Collections.shuffle(list, rnd) で、交換する相手を nextInt(i) でなく nextInt(i + 1) で選ぶ（ADR-022）', file: 'src/engine/collections.js',
    from: '          const j = rnd.members.nextInt([i]);', to: '          const j = rnd.members.nextInt([i + 1]) % i;', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：ConcurrentHashMap の表を広げるとき、lastRun の前の要素を先頭でなく後ろに足す（ADR-023 ★10）', file: 'src/engine/maps.js',
    from: '      if ((bin[j].__h & n) === 0) ln = [bin[j], ...ln];', to: '      if ((bin[j].__h & n) === 0) ln = [...ln, bin[j]];', test: 'tests/chm.test.js' },
  { name: 'スレッド：shutdown() を忘れたプールを見逃す（ADR-023 ★8）', file: 'src/engine/threads.js',
    from: 'if (waiting.every(x => x.idleIn)) throw new PoolNotShutdownError(', to: 'if (false) throw new PoolNotShutdownError(', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：notifyAll() で起こす順を、待ち始めた順の逆にする（ADR-023 ★9）', file: 'src/engine/threads.js',
    from: 'const moved = all ? (l.waitSet ?? []).splice(0) :', to: 'const moved = all ? (l.waitSet ?? []).splice(0).reverse() :', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：submit の Runnable のラムダ式が検査例外を投げても通す（ADR-023 段階 2）', file: 'src/engine/check.js',
    from: '    if (hs.slice(k).some(h => assignable(t, h, classes))) return;', to: '    if (hs.some(h => assignable(t, h, classes))) return;', test: 'tests/adr-examples.test.js' },
  { name: 'スレッド：コレクションのメソッドの呼び出しを競合の候補として見ない（ADR-023 段階 2）', file: 'src/engine/interpreter.js',
    from: "    if (label) rt.threads.access(obj, '(contents)', !READ_ONLY.has(name), node.loc, label);", to: '    if (label) void 0;', test: 'tests/adr-examples.test.js' },

  // コレクション・ストリーム（ADR-007・009・011）
  { name: 'HashMap：hashCode の上位 16 ビットを混ぜない（繰り返しの順序が本物と変わる。ADR-009）', file: 'src/engine/maps.js',
    from: 'const spread = (h) => (h ^ (h >>> 16)) | 0;', to: 'const spread = (h) => h | 0;', test: 'tests/oracle.test.js' },
  { name: 'HashMap：表を広げる時期を 1 つ遅らせる（ADR-009）', file: 'src/engine/maps.js',
    from: 'm.entries.length > Math.floor(t.cap * 0.75)', to: 'm.entries.length > Math.floor(t.cap * 0.75) + 1', test: 'tests/oracle.test.js' },
  { name: '型引数：入れ子の >> を閉じかっこに分けない（ADR-007）', file: 'src/engine/parse.js',
    from: "for (let k = 1; k < m[0].length; k++) at.push(m.index + k);", to: ";", test: 'tests/oracle.test.js' },
  { name: 'ストリーム：filter を要素ごとでなく、先にすべて調べる（ADR-011 例）', file: 'src/engine/streams.js',
    from: "    case 'filter': nn(a0); return next(K, function* (it) { for (const x of it) if (ctx.call(a0, [x], 'test')) yield x; });",
    to: "    case 'filter': nn(a0); return next(K, function* (it) { const xs = [...it].filter(x => ctx.call(a0, [x], 'test')); yield* xs; });", test: 'tests/adr-examples.test.js' },

  // 比べる道具（tests/tools/）
  { name: '比べる道具：こちらの側で char を数として書く（TraceStates.java と書き方がずれる）', file: 'tests/tools/state-changes.js',
    from: "  if (isChar(v)) return `'${String.fromCharCode(v.code)}'`;", to: '  if (isChar(v)) return String(v.code);', test: 'tests/line-state.test.js' },

  // ハーネス（写した hook。Cpp-HAR-005・007・010・016・020）
  { name: 'hook：運用中のリポジトリの Edit を止めない', file: '.claude/hooks/protect-production.py',
    from: '        if name:\n            deny(REASON.format(name=name))\n        return', to: '        return', test: 'tests/harness.test.js' },
  { name: 'hook：pkill -f を止めない', file: '.claude/hooks/command-guard.py', from: '           for w in commands_of(command)):', to: '           for w in []):', test: 'tests/harness.test.js' },
  // 見張りが自分に当たる（Cpp-HAR-034・HAR-015、台帳 XR-022）
  { name: 'hook：while・until の条件の pgrep -f を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if pgrep_full_in_wait(command):', to: '    if False:', test: 'tests/harness.test.js' },
  { name: 'hook：[ ] で自分に当たらない pgrep -f の待ちも止める', file: '.claude/hooks/command-guard.py',
    from: '            if "[" not in p.group(2):', to: '            if True:', test: 'tests/harness.test.js' },
  { name: 'hook：pgrep -f の結果をそのまま kill に渡す形を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if pgrep_full_into_kill(command):', to: '    if False:', test: 'tests/harness.test.js' },
  { name: 'hook：同じコマンドの中の書き換え＋コミットを止めない', file: '.claude/hooks/commit-gate.py',
    from: 'def writes_before_commit(command):\n', to: 'def writes_before_commit(command):\n    return False\n', test: 'tests/harness.test.js' },
  { name: 'hook：コミットの前に coverage の印を照らし合わせない', file: '.claude/hooks/commit-gate.py',
    from: '                r = check("coverage")\n                if not r.get("ok"):', to: '                r = check("coverage")\n                if False:', test: 'tests/harness.test.js' },
  { name: 'hook：画面の入口（src/app.js）の変更に test:dom を求めない', file: '.claude/hooks/commit-gate.py',
    from: 'TEST_DOM_PATHS = ("src/", "samples/", "scripts/build.mjs")', to: 'TEST_DOM_PATHS = ("src/engine/", "src/lang/", "samples/")', test: 'tests/harness.test.js' },
  { name: 'hook：heredoc のコミットのメッセージの test:dom を読まない', file: '.claude/hooks/commit-gate.py',
    from: 'if n and "test:dom" not in raw:', to: 'if n and "test:dom" not in command:', test: 'tests/harness.test.js' },
  { name: 'hook：台帳の済みの項目も見せる', file: '.claude/hooks/cross-repo-ledger.py',
    from: 'if not meta or meta.get("status") != "open":', to: 'if not meta:', test: 'tests/harness.test.js' },
  { name: 'hook：引継ぎより新しい作業中のファイルを見ない', file: '.claude/hooks/handoff-gate.py',
    from: 'if os.path.isfile(full) and os.path.getmtime(full) > handoff_time:', to: 'if False:', test: 'tests/harness.test.js' },
  { name: 'hook：引継ぎに触れないコミットを見ない', file: '.claude/hooks/handoff-gate.py',
    from: 'if HANDOFF not in touched.split("\\n") and int(ct) > handoff_time:', to: 'if False:', test: 'tests/harness.test.js' },
  { name: 'hook：セッションの始まりに、引継ぎの古い節まで見せる（HAR-007）', file: '.claude/hooks/handoff-show.py',
    from: 'if lines[i].startswith("## ")), len(lines))', to: 'if False), len(lines))', test: 'tests/harness.test.js' },
  { name: 'test:dom：抜ける前に配信のサーバーを止めない（Cpp-HAR-017）', file: 'scripts/capture-dom.mjs',
    from: 'for (const ctx of servers) await ctx.dispose();\n', to: '', test: 'tests/harness.test.js' },
  { name: '道具：ポートがふさがっていても次のポートを試さない（Cpp-HAR-023）', file: 'scripts/lib/serve-free.mjs',
    from: "if (!/address already in use/.test(e.message) || i === tries - 1) throw e;", to: 'throw e;', test: 'tests/harness.test.js' },
  { name: 'test:dom：?code= のサンプルの読み込みを待たずに実行する（HAR-002）', file: 'scripts/lib/dom-capture.mjs',
    from: '  await waitForCode(page, url);', to: '', test: 'tests/harness.test.js' },
  // 運用中のリポジトリを守る hook の誤り（Cpp-HAR-026。台帳 XR-012）
  { name: 'hook：heredoc の中身をコマンドと読む', file: '.claude/hooks/protect-production.py',
    from: 'for seg in split_segments(strip_heredocs(command)):', to: 'for seg in split_segments(command):', test: 'tests/harness.test.js' },
  { name: 'hook：引用符の中の文字をリダイレクト・区切りと読む（Cpp-HAR-035・HAR-016、台帳 XR-023）', file: '.claude/hooks/protect-production.py',
    from: '            else:\n                out.append("_")', to: '            else:\n                out.append(ch)', test: 'tests/harness.test.js' },
  { name: 'hook：引用符の中の ; ・ | で区切る（Cpp-HAR-035・HAR-016、台帳 XR-023）', file: '.claude/hooks/protect-production.py',
    from: 'for m in re.finditer(r"&&|\\|\\||;|\\||\\n", masked):', to: 'for m in re.finditer(r"&&|\\|\\||;|\\||\\n", command):', test: 'tests/harness.test.js' },
  { name: 'hook：兄弟のタグの一覧を止める', file: '.claude/hooks/protect-production.py',
    from: 'if sub == "tag" and (not rest', to: 'if False and (not rest', test: 'tests/harness.test.js' },
  // 共有のリポジトリの push（Cpp-HAR-032。HAR-013）
  { name: 'hook：共有のリポジトリの push を、ほかのコマンドとつないでも止めない', file: '.claude/hooks/command-guard.py',
    from: '    if other_push and other_push[1]:', to: '    if False:', test: 'tests/harness.test.js' },
  // 共有のリポジトリでの git add -A（Cpp-HAR-029。台帳 XR-013。HAR-009）
  { name: 'hook：共有のリポジトリの git add -A を止めない（台帳 XR-013）', file: '.claude/hooks/command-guard.py',
    from: '    bulk = bulk_stage_in_other_repo(command, cwd)\n', to: '    bulk = []\n', test: 'tests/harness.test.js' },
  // 文書だけの push では CI を走らせない・push が公開を取り消さない（Cpp-HAR-028。HAR-010）
  { name: 'CI：マニュアルの push でも走らせない', file: '.github/workflows/deploy.yml',
    from: "      - '*.md'\n", to: "      - '*.md'\n      - 'manual/**'\n", test: 'tests/harness.test.js' },
  { name: 'CI：push の実行が公開の実行を取り消す', file: '.github/workflows/deploy.yml',
    from: '-${{ github.ref }}-${{ github.event_name }}', to: '-${{ github.ref }}', test: 'tests/harness.test.js' },

  { name: 'hook：文書を変えたコミットの前に、文書のテストを流さない（Cpp-HAR-022）', file: '.claude/hooks/commit-gate.py',
    from: 'if any(f.startswith(DOCS_PATHS) for f in files):', to: 'if False:', test: 'tests/harness.test.js' },

  // 文書の約束（tests/docs.test.js・tests/manual.test.js）
  { name: 'マニュアル：日本語版だけ「まだ使えないもの」を直し忘れる（Cpp-HAR-019）', file: 'manual/manual.html',
    from: '<code>float</code>、レコードのパターン（<code>case Point(int x, int y)</code>）・<code>sealed</code>・ジェネリクスの <code>record</code>、', to: '<code>float</code>、', test: 'tests/manual.test.js' },
  { name: '文書：例のテストのない ADR', file: 'docs/adr/ADR-099-probe.md', from: null, to: '# ADR-099\n\n## 利用者に見える例\n', test: 'tests/docs.test.js' },
  { name: '文書：索引にない HAR', file: 'docs/harness/HAR-099-probe.md', from: null, to: '# HAR-099\n', test: 'tests/docs.test.js' },
  { name: '文書：台帳の番号のない、他のリポジトリに回した課題（Cpp-HAR-016）', file: 'docs/adr/ADR-098-probe.md', from: null,
    to: '# ADR-098\n\n## 影響\n\n- 画面の変更になるので、使ってみてから決める\n', test: 'tests/docs.test.js' },
  { name: '文書：ADR を足しても、写しの反映済みの印を上げない（Cpp-HAR-021）', file: 'docs/adr/ADR-097-probe.md', from: null, to: '# ADR-097\n', test: 'tests/docs.test.js' },
  // わざと壊す確認の一時的な作業ツリーからも、台帳・CppVisualizer を見て調べる（Cpp-HAR-030。台帳 XR-014。HAR-011）
  { name: '文書：台帳にない番号（XR-NNN）を引継ぎに書く（HAR-011）', file: 'docs/handoff.md', from: '\n### 今の状態\n', to: '\n### 今の状態\n\n- 台帳 XR-999 の probe\n', test: 'tests/docs.test.js' },
  { name: '文書：CppVisualizer の HAR を読んだ印を古くする（HAR-011）', file: 'docs/harness/README.md', from: '<!-- 反映済み: Cpp-HAR-0', to: '<!-- 反映済み: Cpp-HAR-001 --><!-- 0', test: 'tests/docs.test.js' },
  { name: '文書：引継ぎに古い「0.」の節を残す（Cpp-HAR-021）', file: 'docs/handoff.md', from: '\n## 0. 最新', to: "\n## 0'. 前のセッション\n\n## 0. 最新", test: 'tests/docs.test.js' },
  // 上限の深さで画面を動かす（Cpp-HAR-033 を写す。HAR-014、台帳 XR-021）：「上限を 3000 段にする」壊し方は 2026-12-05 に外した。
  // 画面（multilang-2026.12.04.6 から）が深い呼び出しツリーを再帰せずにたどるようになり、3000 段でも止まらない（壊れた状態を作れない。HAR-014 の追記）
  // 深い再帰の画面のテストを単独で流す（Cpp-HAR-043 を写す。HAR-023、台帳 XR-066）
  ...[
    ['単独で流すテストを、ほかと並べて流す', "f.endsWith('.test.js') && !ALONE_TESTS.includes(f)", "f.endsWith('.test.js')"],
    ['後回しにしても、全部を確かめた印を書く', "deferAlone ? 'coverage-part' : 'coverage'", "'coverage'"],
    ['後回しにした確認のあとでソースが変わっても、印を仕上げる', '  if (!r.ok) return false;', '  if (!r.stamp) return false;'],
  ].map(([name, from, to]) => ({ name: `単独のテスト：${name}`, file: 'scripts/lib/alone-tests.mjs', from, to, test: 'tests/harness.test.js' })),
  // 書き込みの追跡（ADR-014。write-tracking.js）：知らせ忘れると、外側のフレームが古い値のまま表示される
  { name: '記録：配列の要素への代入を、書き込みとして知らせない', file: 'src/engine/interpreter.js',
    from: "checkArrayStore(arr, v, node.loc, rt); noteHeapWrite(); arr[idx] = v;", to: "checkArrayStore(arr, v, node.loc, rt); arr[idx] = v;", test: 'tests/write-tracking.test.js' },
  { name: '記録：フィールドへの代入を、書き込みとして知らせない', file: 'src/engine/interpreter.js',
    from: 'rt.threads.access(obj, name, true, loc, label); noteHeapWrite(); obj.fields[name] = v;', to: 'rt.threads.access(obj, name, true, loc, label); obj.fields[name] = v;', test: 'tests/write-tracking.test.js' },
  { name: '記録：組み込みのメソッドがラムダ式を呼ぶ合間の書き換え（replaceAll）を知らせない', file: 'src/engine/interpreter.js',
    from: '      // 組み込みのメソッド（replaceAll など）は、ラムダ式を呼ぶ合間にも中身を書き換えるので、呼ぶ前に知らせる（ADR-014）\n      noteHeapWrite();\n', to: '', test: 'tests/write-tracking.test.js' },
  // 「スコープの変数への書き込みを覚えない」は入れない：Java では外側のフレームのローカル変数を内側から書き換えられず、差が出ない（ADR-014）
  // わざと壊す確認そのものの選び方（Cpp-HAR-036・HAR-017、台帳 XR-034）。壊す場所の文字列は、この表の中に同じ並びで書かない
  // （表もこのファイルにあるので 2 か所になる。' + ' で分ける）
  ...[
    ['テストのファイルが変わっても流し直さない', 'scripts/mutation-check.mjs', 'for (const f of [m.file, ' + 'm.test]) if', 'for (const f of [m.file]) if'],
    ['コミットするテストのファイルに関わる通りを選ばない', 'scripts/mutation-check.mjs', '(f === m.file || ' + 'f === m.test ||', '(f === m.file ||'],
    ['前に通った鍵と比べず、新しい通りだけを流す', 'scripts/mutation-check.mjs', '&& keys[m.name] ' + '!== mutationKey(m, root));', '&& !(m.name in keys));'],
    ['見逃した通りの鍵を印に残す', 'scripts/mutation-check.mjs', ' && !drop.' + 'includes(n)));', '));'],
    ['コミットの前に通りの印を照らし合わせない', '.claude/hooks/commit-gate.py', 'r = mutation_status(files)\n            if not r.get("ok"):', 'r = mutation_status(files)\n            if False:'],
    ['全部を流してから 1 日たっても知らせない', '.claude/hooks/handoff-show.py', 'timedelta(days=1)', 'timedelta(days=7)'],
    // 一時的な作業ツリーの片付け（Cpp-HAR-037・HAR-019、台帳 XR-035）
    ['前の回が残した作業ツリーを片付けない', 'scripts/mutation-check.mjs', 'return m && !(m[1] && ' + 'alive(Number(m[1])));', 'return false;'],
    ['テストを止めるとき、node --test の親だけを止める', 'scripts/mutation-check.mjs', "try { process.kill(-p.pid, " + "'SIGKILL'); }", "try { process.kill(p.pid, 'SIGKILL'); }"],
    // 画面の比べの一時的な作業ツリーの片付け（Cpp-HAR-042 を受けて HAR-019 を写す。HAR-022）
    ['画面の比べ：前の回の作業ツリーを、作った回が動いていても片付ける', 'scripts/lib/stale-dirs.mjs', 'return !(m && ' + 'alive(Number(m[1])));', 'return true;'],
    ['画面の比べ：起動のときに前の回の作業ツリーを片付けない', 'scripts/capture-dom.mjs', 'for (const dir of removeStaleWorktrees(' + 'ROOT, DOM_PREFIX))', 'for (const dir of [])'],
  ].map(([name, file, from, to]) => ({ name: `わざと壊す確認：${name}`, file, from, to, test: 'tests/harness.test.js' })),
  // 画面が JS のエンジンから読み込む名前を集める（Cpp-HAR-038 の追記・HAR-018、台帳 XR-036）
  { name: 'ビルド：JS のエンジンの代わりで、as の別名を名前と読む', file: 'scripts/build.mjs',
    from: "const name = part.trim().split(/\\s+as\\s+/)[0];", to: 'const name = part.trim().split(/\\s+/).pop();', test: 'tests/harness.test.js' },
  { name: 'ビルド：JS のエンジンの代わりで、入れ子のディレクトリを見ない', file: 'scripts/build.mjs',
    from: 'if (e.isDirectory()) walk(join(d, e.name));', to: 'if (e.isDirectory()) continue;', test: 'tests/harness.test.js' },
  // 画面の作業ブランチのタグの前の印は、タグを作るときだけ求める（一覧を見るだけの形を止めない。Cpp-HAR-041・HAR-021、台帳 XR-042）
  { name: 'hook：タグの一覧の形（--sort・--contains など）も、タグを作る形とみなす', file: '.claude/hooks/commit-gate.py',
    from: '    if any(a.split("=")[0] in TAG_LIST_OPTS or (a.startswith("-n") and a[2:].isdigit()) for a in args):\n        return False\n', to: '', test: 'tests/harness.test.js' },
  { name: 'hook：タグの選択肢の値（-m のメッセージ）を、タグの名前とみなさない', file: '.claude/hooks/commit-gate.py',
    from: '        if a in TAG_VALUE_OPTS:\n            skip = True\n            continue\n', to: '', test: 'tests/harness.test.js' },
  // 共有のリポジトリのブランチの push は、確かめたコミットを名指しする（Cpp-HAR-040・HAR-020）
  { name: 'hook：共有のリポジトリで、名指ししないブランチの push を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if other_push and unpinned_branch_push(other_push[0], other_push[2]):', to: '    if False:', test: 'tests/harness.test.js' },
  { name: 'hook：共有のリポジトリで、行き先だけの push（今のブランチ）を名指しとみなす', file: '.claude/hooks/command-guard.py',
    from: '        return True       # 今のブランチを、その時の先頭まで出す', to: '        return False', test: 'tests/harness.test.js' },

  // インタープリター単体（ADR-017）：約束した API と配布物
  { name: 'ライブラリ：エラーメッセージの既定の言語を日本語にする（ADR-017。PyVisualizer の ADR-019 決定 4）', file: 'src/lib/java-interpreter.js',
    from: "lang = 'en' } = {}) {", to: "lang = 'ja' } = {}) {", test: 'tests/library.test.js' },
  { name: 'ライブラリ：上限で止まったのを step-limit にしない（internal-error になる）', file: 'src/lib/java-interpreter.js',
    from: 'if (cause instanceof RangeError && MAX_STEPS_MESSAGE.test(cause.message)) {', to: 'if (false) {', test: 'tests/library.test.js' },
  { name: 'ライブラリ：コンパイルエラーを internal-error にする（ADR-017 決定 2）', file: 'src/lib/java-interpreter.js',
    from: '    if (e instanceof JavaCompileError) {', to: '    if (false) {', test: 'tests/library.test.js' },
  { name: 'ライブラリ：英語の error.message を、getMessage() でなく日本語にする（ADR-017 決定 3）', file: 'src/lib/java-interpreter.js',
    from: 'err(cause.javaClass, cause.javaMessage ?? null, ja, cause.javaLoc)', to: 'err(cause.javaClass, ja, ja, cause.javaLoc)', test: 'tests/library.test.js' },
  { name: 'ライブラリ：types を env の名前に絞らない（まだ宣言していない変数の型が入る。ADR-017 決定 6）', file: 'src/lib/java-interpreter.js',
    from: '  for (const s of envs) for (const k of Object.keys(s)) if (table[k] !== undefined && !(k in out)) out[k] = table[k];\n  return out;', to: '  return table;', test: 'tests/library.test.js' },
  { name: 'ライブラリ：long を JSON の数にする（桁が丸められる。ADR-017 決定 4）', file: 'src/lib/to-json.js',
    from: "if (typeof v === 'bigint') return { type: 'long', value: String(v) };", to: "if (typeof v === 'bigint') return Number(v);", test: 'tests/library.test.js' },
  { name: 'ライブラリ：String に同一性を持たせない（== の違いが JSON から読めない。ADR-017 決定 4）', file: 'src/lib/to-json.js',
    from: 'const hasIdentity = (v) => v instanceof JString || isArray(v)', to: 'const hasIdentity = (v) => isArray(v)', test: 'tests/library.test.js' },
  { name: 'ライブラリ：循環で自分を指す所の番号を、中を書いた後に決める（ref に id がない）', file: 'src/lib/to-json.js',
    from: '      const id = ids.size + 1;\n      ids.set(v, id);   // 中を書く前に番号を決める（循環で自分を指す所が ref になる）\n      const { type, ...rest } = body(v);',
    to: '      const { type, ...rest } = body(v);\n      const id = ids.size + 1;\n      ids.set(v, id);', test: 'tests/library.test.js' },
  { name: 'ライブラリ：repr で利用者の toString() を実行の記録器の上で呼ぶ（出力・トレースが足される）', file: 'src/lib/to-json.js',
    from: '  rt.recorder = createRecorder(DETACHED_MAX_STEPS);\n', to: '', test: 'tests/library.test.js' },
  { name: 'ライブラリ：repr でハッシュの数を ? にしない（実行中に表示した数と合わない数が出る。ADR-017 決定 5）', file: 'src/lib/to-json.js',
    from: '  rt.hashes = NO_HASHES;\n', to: '', test: 'tests/library.test.js' },
  { name: 'ライブラリ：配布物の先頭に、中に含めたパッケージのライセンスを書かない', file: 'scripts/build-lib.mjs',
    from: "    ...packages.map(p => ` *   ${p.name} (${p.license}) ${p.copyright}`),\n", to: '', test: 'tests/library.test.js' },
  { name: 'ライブラリ：共通コアのタグが変わっても、Release に出していない変更として知らせない', file: 'scripts/lib/unreleased.mjs',
    from: "const coreChanged = coreAt(last) !== coreAt('HEAD');", to: 'const coreChanged = false;', test: 'tests/library.test.js' },
];

// 表はテストからも読む（壊す場所がソースにあるかを、全体を流す前に確かめる。tests/harness.test.js。Cpp-HAR-031 を写す。HAR-012）
export { MUTATIONS };

// ── 通りごとの印（Cpp-HAR-036・HAR-017、台帳 XR-034） ──

const STAMP = () => join(stampDir(), 'mutation.json');
const contents = (root, f) => existsSync(join(root, f)) ? readFileSync(join(root, f)) : Buffer.from('\0absent\0');

/**
 * 文書（引継ぎ・マニュアル・ADR）は、文書のテストに読ませる材料として壊すだけなので、中身は鍵に入れない
 * （引継ぎはセッションごとに変わり、文書だけのコミットのたびに流すことになる。文書のテストは commit-gate.py がその場で流す。
 * 壊す場所が残っているかは tests/harness.test.js の HAR-012 のテストが見る）
 */
export const isDoc = (f) => /^(docs\/|manual\/|CLAUDE\.md$|README(\.en)?\.md$)/.test(f);

/** 通りの鍵：壊し方（ファイル・壊す前後・テスト）と、壊すファイル・テストのファイルの中身のハッシュ */
export function mutationKey(m, root = ROOT) {
  const h = createHash('sha256').update(JSON.stringify([m.file, m.from, m.to, m.test])).update('\0');
  for (const f of [m.file, m.test]) if (!isDoc(f)) h.update(f).update('\0').update(contents(root, f)).update('\0');
  return h.digest('hex');
}

/** 通りが、変えたファイルに関わるか（壊すファイル・テストのファイル。表そのものを変えたら、どれも関わる。文書は見ない） */
export function touches(m, files) {
  return files.some(f => !isDoc(f) && (f === m.file || f === m.test || f === 'scripts/mutation-check.mjs'));
}

/** まだ流していない（前に通ってから鍵が変わった）通り。files があれば、それに関わる通りだけ */
export function selectStale(list, keys, { files = null, root = ROOT } = {}) {
  return list.filter(m => (!files || touches(m, files)) && keys[m.name] !== mutationKey(m, root));
}

export function readMutationStamp() {
  try { return JSON.parse(readFileSync(STAMP(), 'utf8')); } catch { return { keys: {} }; }
}

/** 通った通りの鍵を印に足し、見逃した通り（drop）と表にない名前は消す。full なら、全部を流して見逃しがなかった日時も書く */
export function writeMutationStamp(passed, { full = false, drop = [], list = MUTATIONS } = {}) {
  const old = readMutationStamp();
  const names = new Set(list.map(m => m.name));
  const keys = Object.fromEntries(Object.entries({ ...old.keys, ...passed }).filter(([n]) => names.has(n) && !drop.includes(n)));
  const stamp = { name: 'mutation', at: new Date().toISOString(), fullAt: full ? new Date().toISOString() : old.fullAt ?? null, keys };
  mkdirSync(stampDir(), { recursive: true });
  writeFileSync(STAMP(), JSON.stringify(stamp, null, 2));
  return stamp;
}

// ── 一時的な作業ツリーの片付け（Cpp-HAR-037 を写す。HAR-019、台帳 XR-035） ──

/**
 * 前の回が残した一時的な作業ツリー・ディレクトリ。名前に作ったプロセスの番号を入れ、その番号のプロセスがもういない
 * （または番号のない古い名前の）ものを返す。SIGKILL で止められると exit の片付けが動かず残る（JSInterpreter の HAR-004）
 * @param {string[]} dirs 候補（/tmp の javav-mutation-* と、git worktree list の作業ツリー）
 * @param {(pid: number) => boolean} alive
 */
export function staleMutationDirs(dirs, alive) {
  return [...new Set(dirs)].filter(dir => {
    const m = basename(dir).match(/^javav-mutation-(?:(\d+)-)?/);
    return m && !(m[1] && alive(Number(m[1])));
  });
}
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** テストを自分のプロセスグループで動かす（止めるときに、node --test の子のテストのプロセスと、その先の java・JDI まで止めるため） */
export function spawnGroup(cmd, args, opts) {
  return spawn(cmd, args, { ...opts, detached: true });
}
/**
 * プロセスグループごと止める。node --test の親だけを止めると、子のテストのプロセスが動き続け、
 * 消した後の作業ツリーに本物の結果（tests/.cache/）を書いてディレクトリを作り直していた（CppVisualizer で /tmp に 4 つ残っていた）
 */
export function killGroup(p) {
  try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* もう終わった */ } }
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) main();

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--status') {
    // commit-gate.py が使う：変えたファイル（引数）に関わる通りのうち、まだ流していないもの
    const stale = selectStale(MUTATIONS, readMutationStamp().keys ?? {}, { files: args.slice(1) });
    console.log(JSON.stringify({ ok: !stale.length, stale: stale.map(m => m.name) }));
    process.exit(stale.length ? 1 : 0);
  }
  const all = args.includes('--all');
  const deferAlone = args.includes('--defer-alone'), aloneOnly = args.includes('--alone');
  const only = args.filter(a => !['--all', '--defer-alone', '--alone'].includes(a));
  const isAlone = (m) => ALONE_TESTS.includes(m.test);
  const keysAtStart = new Map(MUTATIONS.map(m => [m.name, mutationKey(m)]));   // 確かめる中身（途中で変わった通りは印に書かない。Cpp-HAR-004）
  const selected = all ? MUTATIONS
    : only.length ? MUTATIONS.filter(m => only.some(o => m.name.includes(o)))
    : selectStale(MUTATIONS, readMutationStamp().keys ?? {});
  const targets = selected.filter(m => deferAlone ? !isAlone(m) : aloneOnly ? isAlone(m) : true);
  if (deferAlone && targets.length < selected.length) console.log(`単独で流すテストを使う ${selected.length - targets.length} 通りは後回し（ほかの確認が終わったら npm run test:alone）`);
  if (!targets.length) {
    console.log(only.length ? '名前に合う通りがない' : `前に通ってから変わった通りはない（${MUTATIONS.length} 通り。全部を流すときは --all）`);
    process.exit(only.length ? 1 : 0);
  }
  if (!all && !only.length) console.log(`前に通ってから変わった ${targets.length} 通り（${MUTATIONS.length} 通りのうち）を流す（全部は --all）`);
  // 並べる数（Cpp-HAR-034 を写した。HAR-015、台帳 XR-022）：作業ツリーを 1 つずつ作り、それぞれで 1 通りずつ流す。
  // 1 つずつ順に流すと時間がかかり、1 回分の作業の待ちのいちばん長い所だった。画面のテストは空いたポートを探し、本物の Java の結果のキャッシュ（tests/.cache/）は作業ツリーごとなので、並べてもぶつからない
  const jobs = Math.max(1, Math.min(Number(process.env.JAVAV_MUTATION_JOBS) || Math.min(4, cpus().length), targets.length));

  // 一時的な作業ツリー：HEAD に、今の作業中の変更（追跡中・未追跡）を重ねる
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  const overlay = overlayFiles(ROOT);
  const dirs = [];
  // 前の回が SIGKILL で止められて残した作業ツリー・ディレクトリを片付ける（HAR-019）
  const listed = [...git('worktree', 'list', '--porcelain').matchAll(/^worktree (.+)$/gm)].map(m => m[1]);
  const inTmp = readdirSync(tmpdir()).filter(n => n.startsWith('javav-mutation-')).map(n => join(tmpdir(), n));
  for (const dir of staleMutationDirs([...listed, ...inTmp], isAlive)) {
    try { git('worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); }
  }
  git('worktree', 'prune');
  process.on('exit', () => {
    for (const p of running) killGroup(p);
    for (const dir of dirs) { try { git('worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); } }
  });
  // 止められたときも片付ける（止めた後に一時的な作業ツリーが残った。GoVisualizer の HAR-009。Cpp-HAR-034・HAR-015）
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));
  const running = new Set();
  for (let w = 0; w < jobs; w++) {
    const dir = mkdtempSync(join(tmpdir(), `javav-mutation-${process.pid}-`));
    git('worktree', 'add', '--detach', dir, 'HEAD');
    dirs.push(dir);
    for (const f of overlay.copy) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      cpSync(join(ROOT, f), join(dir, f));
    }
    for (const f of overlay.remove) rmSync(join(dir, f), { force: true });
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    if (existsSync(join(ROOT, 'tests/.cache'))) cpSync(join(ROOT, 'tests/.cache'), join(dir, 'tests/.cache'), { recursive: true });
  }

  /**
   * テストを流し、通ったか。時間切れは 'timeout'（見つけたことにしない。GoVisualizer の HAR-002）。
   * node --test は SIGTERM を自分で受け止めるので、忙しいと止まらない（40 分以上止まらなかった）。SIGKILL で止める
   */
  function passes(dir, test) {
    return new Promise((res) => {
      const p = spawnGroup('node', ['--test', test], { cwd: dir, stdio: 'ignore' });
      running.add(p);
      const timer = setTimeout(() => killGroup(p), 600_000);
      p.on('close', (code, signal) => { clearTimeout(timer); running.delete(p); res(signal === 'SIGKILL' ? 'timeout' : code === 0); });
    });
  }
  /** 仕事の列を、作業ツリーの数だけ並べて片付ける（作業ツリーごとに 1 つずつ）。単独で流すテストの仕事は、ほかが終わってから 1 つずつ（HAR-023） */
  async function pool(items, testOf, work) {
    const queue = items.filter(x => !ALONE_TESTS.includes(testOf(x)));
    await Promise.all(dirs.map(async (dir) => { while (queue.length) await work(dir, queue.shift()); }));
    for (const x of items.filter(x => ALONE_TESTS.includes(testOf(x)))) await work(dirs[0], x);
  }

  // 壊す前に、使うテストがすべて通ることを確かめる（もともと失敗していたら、見つけたことにならない）
  const broken = [];
  await pool([...new Set(targets.map(m => m.test))], t => t, async (dir, t) => { if (await passes(dir, t) !== true) broken.push(t); });
  if (broken.length) { console.log(`✗ 壊す前から ${broken.join('・')} が失敗している（先に直す）`); process.exit(1); }

  let missed = 0;
  const passed = {}, failed = [];
  await pool(targets, m => m.test, async (dir, m) => {
    const p = join(dir, m.file);
    const orig = m.from === null ? null : readFileSync(p, 'utf8');
    if (orig !== null && orig.split(m.from).length !== 2) {
      console.log(`? ${m.name}：壊す場所が見つからない（${m.file}。ソースが変わったら、ここを直す）`);
      missed++;
      failed.push(m.name);
      return;
    }
    writeFileSync(p, orig === null ? m.to : orig.replace(m.from, m.to));
    const r = await passes(dir, m.test);
    const caught = r === false;
    if (orig === null) rmSync(p); else writeFileSync(p, orig);
    console.log(`${caught ? '✓' : '✗'} ${m.name}${caught ? '' : r === 'timeout' ? `：${m.test} が 10 分で終わらない（時間切れ。テストの書き方を直す）` : `：${m.test} が見逃した`}`);
    if (!caught) { missed++; failed.push(m.name); }
    else if (mutationKey(m) === keysAtStart.get(m.name)) passed[m.name] = keysAtStart.get(m.name);
  });
  console.log(missed ? `\n${targets.length} 通りのうち ${missed} 通りを見逃した（テストを直す）` : `\n${targets.length} 通りすべてを、テストが見つけた（${jobs} つ並べて流した）`);
  // 見つけた通りの鍵を印に書く（コミットの前に、hook がコミットするファイルに関わる通りを照らし合わせる）
  const full = all && targets.length === MUTATIONS.length;   // 後回しにした通りがあれば、全部を流したことにしない
  const changed = targets.filter(m => keysAtStart.get(m.name) !== mutationKey(m)).length;
  writeMutationStamp(passed, { full: full && !missed && !changed, drop: failed });
  console.log(`印を書いた（.harness/mutation.json。${Object.keys(passed).length} 通り${full && !missed && !changed ? '。全部の通りを流した日時も' : ''}）`);
  if (changed) console.log(`確かめている途中で ${changed} 通りのファイルが変わったので、その通りは印に書かない（もう一度流す）`);
  process.exit(missed ? 1 : 0);
}
