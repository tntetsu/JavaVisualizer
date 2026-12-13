/**
 * run.mjs — Java のファイルを実行し、出力を表示する。インタープリター単体の CLI（java-interpreter-cli.mjs）の元（ADR-017）
 *
 *   node scripts/run.mjs Main.java [入力のファイル] [--stdin 入力のファイル] [--lang en|ja] [--max-steps N] [--trace out.json] [--no-env] [--no-flows]
 *
 * 公開用の層（src/lib/java-interpreter.js）の run() を使う。scripts/build-lib.mjs が、ライブラリを中に含めた 1 ファイルにする。
 * - 標準出力にプログラムの出力、標準エラーにほかのスレッドの例外の 1 行・エラー・イベントの数を出す
 * - 例外で終わったときは、本物の JVM と同じ 1 行（Exception in thread "main" java.lang.ArithmeticException: / by zero）に行番号を添える。
 *   構文・コンパイルエラーは Main.java:3: error: ';' expected の形（javac と同じ）
 * - 入力のファイルは Scanner が読む（第 2 引数か --stdin）。省いても Main.java と同じ名前の Main.stdin があれば読む（tests/oracle.test.js と同じ）
 * - --lang：エラーメッセージの言語（既定 en。ja は初学者向けの日本語の説明）
 * - --max-steps：記録するイベントの数の上限（既定 2,000,000）
 * - --trace：トレースを JSON（traceToJSON の形）でファイルに書く。--no-env で各イベントの変数と型を、--no-flows でスレッドの写しを省く
 * - 終了コード：0 正常、1 Java の誤り・上限、2 使い方の誤り
 */
import { run, traceToJSON, VERSION } from '../src/lib/java-interpreter.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const USAGE = 'usage: java-interpreter Main.java [stdin-file] [--stdin file] [--lang en|ja] [--max-steps N] [--trace out.json] [--no-env] [--no-flows]';

/**
 * 引数を読む
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const opts = { lang: 'en', maxSteps: 2_000_000, trace: null, env: true, flows: true, files: [], stdin: null, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lang') opts.lang = argv[++i];
    else if (a === '--max-steps') opts.maxSteps = Number(argv[++i]);
    else if (a === '--trace') opts.trace = argv[++i];
    else if (a === '--stdin') opts.stdin = argv[++i];
    else if (a === '--no-env') opts.env = false;
    else if (a === '--no-flows') opts.flows = false;
    else if (a === '--version') opts.version = true;
    else if (a.startsWith('--')) return { error: `unknown option: ${a}` };
    else opts.files.push(a);
  }
  if (opts.version) return opts;
  if (!opts.files[0]) return { error: 'no program file' };
  if (!['en', 'ja'].includes(opts.lang)) return { error: `--lang must be en or ja: ${opts.lang}` };
  if (!Number.isInteger(opts.maxSteps) || opts.maxSteps <= 0) return { error: '--max-steps must be a positive integer' };
  if (opts.trace === undefined) return { error: '--trace needs a file name' };
  if (opts.stdin === undefined) return { error: '--stdin needs a file name' };
  return opts;
}

/** Java の例外ではない、止まり方の誤り（ADR-023 追記（ライブラリ）） */
const THREAD_ERRORS = new Set(['Deadlock', 'PoolNotShutdown']);

/** エラーの 1 行（英語は javac・JVM の形、日本語は説明に行番号） */
function errorLine(r, file, lang) {
  const e = r.error;
  if (r.status === 'syntax-error') {
    return lang === 'ja' ? `${e.type === 'SyntaxError' ? '構文エラー' : 'コンパイルエラー'}（${e.line}行目）: ${e.message}` : `${basename(file)}:${e.line}: error: ${e.message}`;
  }
  if (r.status === 'runtime-error') {
    if (lang === 'ja') return `実行時エラー（${e.line}行目）: ${e.message}`;
    // デッドロック・shutdown() を忘れたプール（本物は止まったまま終わらないので、本物の文面はない）
    if (THREAD_ERRORS.has(e.type)) return `${e.type}: ${e.message}${e.line ? ` (line ${e.line})` : ''}`;
    return `Exception in thread "main" ${e.type}${e.message !== null ? `: ${e.message}` : ''}${e.line ? ` (line ${e.line})` : ''}`;
  }
  return e.message;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.error) {
    console.error(`${opts.error}\n${USAGE}`);
    process.exit(2);
  }
  if (opts.version) {
    console.log(VERSION);
    return;
  }
  const [file, stdinArg] = opts.files;
  if (!existsSync(file)) {
    console.error(`no such file: ${file}\n${USAGE}`);
    process.exit(2);
  }
  const src = readFileSync(file, 'utf8');
  const stdinFile = opts.stdin ?? stdinArg ?? file.replace(/\.java$/, '.stdin');
  if ((opts.stdin ?? stdinArg) && !existsSync(stdinFile)) {
    console.error(`no such file: ${stdinFile}\n${USAGE}`);
    process.exit(2);
  }
  const stdin = existsSync(stdinFile) && stdinFile !== file ? readFileSync(stdinFile, 'utf8') : '';
  const r = run(src, { maxSteps: opts.maxSteps, stdin, lang: opts.lang });
  for (const l of r.output) process.stdout.write(l + '\n');
  if (opts.trace) {
    writeFileSync(opts.trace, JSON.stringify({ version: VERSION, status: r.status, output: r.output, stderr: r.stderr, error: r.error,
      races: r.races, trace: traceToJSON(r.trace, { env: opts.env, flows: opts.flows }) }));
  }
  // ほかのスレッドの捕まえられなかった例外の 1 行は、本物と同じく標準エラーへ
  for (const l of r.stderr) console.error(l);
  if (r.error) console.error(errorLine(r, file, opts.lang));
  console.error(`[trace ${r.trace.length}]`);
  if (r.status !== 'ok') process.exitCode = 1;
}

main();
