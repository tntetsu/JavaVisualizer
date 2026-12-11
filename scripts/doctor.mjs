/**
 * doctor.mjs — 開発環境の点検（docs/harness-plan.md 3.3 節。CppVisualizer の写し、Cpp-HAR-009）
 *
 *   npm run doctor
 *
 * テスト・本物との比較・画面の確認に要るものがそろっているかを調べ、足りなければ直し方を表示する。
 * CI と同じものが手元にあるか（兄弟の worktree のタグ・git に入っていない作ったファイル）も調べる。
 * 足りないものがあれば終了コード 1。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unreleasedNote } from './lib/unreleased.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const PROJECTS = resolve(ROOT, '..');
const sh = (cmd, args, opts = {}) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim(); } catch { return null; }
};

let bad = 0;
const check = (label, ok, fix = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${ok || !fix ? '' : `\n    → ${fix}`}`);
  if (!ok) bad++;
};

// 処理系（本物との比較）
const javaVer = (() => { try { return execFileSync('sh', ['-c', 'java -version 2>&1'], { encoding: 'utf8' }); } catch { return null; } })();
const javaMajor = Number(javaVer?.match(/version "(\d+)/)?.[1] ?? 0);
check(`java ${javaMajor || '（ない）'}（21 以上。java Main.java で javac なしに実行する。CI も 21）`, javaMajor >= 21, 'sudo apt install -y openjdk-21-jdk');
const jdi = sh('java', ['--list-modules']);
check('JDI（jdk.jdi モジュール。変数の状態の比較 tests/tools/TraceStates.java）', !!jdi?.includes('jdk.jdi'), 'JRE でなく JDK を入れる（openjdk-21-jdk）');
check('python3（hooks）', !!sh('python3', ['--version']), 'sudo apt install -y python3');
const nodeMajor = Number(process.versions.node.split('.')[0]);
check(`Node.js ${process.versions.node}（22 以上。CI と同じ）`, nodeMajor >= 22, 'Node.js 22 を入れる');

// 依存（package.json の file: 参照と、兄弟の worktree）
const claude = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
const latest = claude.match(/いまの最新は JSInterpreter の `([^`]+)`・`([^`]+)`・`([^`]+)`[^、]*、JSVisualizer の `([^`]+)`/);
const siblings = [
  ['../JSInterpreter-core（共通コア、feature/interp-core）', join(PROJECTS, 'JSInterpreter-core'), latest?.[1], 'node_modules/js-interpreter'],
  ['../JSVisualizer-multilang（画面、feature/multilang）', join(PROJECTS, 'JSVisualizer-multilang'), latest?.[4], 'node_modules/js-visualizer'],
  // 画面の build:interp が JS のエンジンの bundle を作る元（台帳 XR-037）。このリポジトリの node_modules からは指さない
  ['../JSInterpreter-lezer（JS のエンジン、feature/js-lezer）', join(PROJECTS, 'JSInterpreter-lezer'), latest?.[3], null],
];
for (const [label, dir, tag, link] of siblings) {
  check(`${label} がある`, existsSync(dir), `git worktree で作る（CLAUDE.md「関連リポジトリ」）`);
  if (!existsSync(dir)) continue;
  if (link) {
    const linked = existsSync(join(ROOT, link)) && realpathSync(join(ROOT, link)) === realpathSync(dir);
    check(`  ${link} がそこを指す`, linked, 'npm install');
  }
  if (tag) {
    const has = sh('git', ['-C', dir, 'merge-base', '--is-ancestor', tag, 'HEAD']) !== null;
    check(`  CLAUDE.md の最新のタグ ${tag} を含む（CI と同じか、それより新しい）`, has, `git -C ${dir} fetch --tags && git -C ${dir} pull`);
  }
}
const jsv = join(PROJECTS, 'JSVisualizer-multilang');
check('../JSVisualizer-multilang/node_modules（画面の依存）', existsSync(join(jsv, 'node_modules')), `cd ${jsv} && npm install`);
check('../JSVisualizer-multilang/web/interpreter.bundle.js（git に入っていない。テストが読み込む。Cpp-HAR-009）',
  existsSync(join(jsv, 'web/interpreter.bundle.js')), `cd ${jsv} && npm run build:interp（../JSInterpreter-lezer とその node_modules が要る。台帳 XR-037）`);
check('node_modules（このリポジトリの依存）', existsSync(join(ROOT, 'node_modules')), 'npm install');

// 画面の確認（Playwright のブラウザ）
let chromiumOk = false;
try {
  const { chromium } = await import('playwright');
  chromiumOk = existsSync(chromium.executablePath());
} catch { /* 入っていない */ }
check('Playwright の Chromium（画面のテスト・撮影）', chromiumOk, 'npx playwright install chromium');

// ハーネス
check('hooks の設定（.claude/settings.json）', existsSync(join(ROOT, '.claude/settings.json')));
for (const h of ['protect-production.py', 'command-guard.py', 'commit-gate.py', 'cross-repo-ledger.py', 'handoff-gate.py', 'handoff-show.py']) {
  check(`  hook ${h}`, existsSync(join(ROOT, '.claude/hooks', h)));
}

// インタープリター単体（ADR-017）：前の Release の後に、配布物の中身（エンジン・公開用の層・共通コアのタグ）が変わったか。
// 足りないものではないので数えない（出し忘れて、画面とライブラリが黙って食い違い続けるのを防ぐための知らせ）
console.log(`ℹ インタープリター単体：${unreleasedNote((args) => sh('git', ['-C', ROOT, ...args]))}`);

console.log(bad ? `\n${bad} 個が足りない（→ の直し方を見る）` : '\nすべてそろっている');
process.exit(bad ? 1 : 0);
