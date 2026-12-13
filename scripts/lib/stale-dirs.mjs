/**
 * stale-dirs.mjs — 前の回が残した一時的な作業ツリー（git worktree）・ディレクトリを片付ける（HAR-022。HAR-019 の片付けを、
 * 画面の比べ（capture-dom.mjs）にも写したもの）
 *
 * 作業ツリーの名前に作ったプロセスの番号を入れ（<接頭辞><pid>-…）、起動のときに、番号のプロセスがもういない
 * （または番号のない古い名前の）ものを片付ける。SIGKILL で止められると exit の片付けが動かず残る（Cpp-HAR-042）。
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/**
 * 片付ける作業ツリー・ディレクトリを選ぶ
 * @param {string[]} dirs 候補（/tmp の <接頭辞>* と、git worktree list の作業ツリー）
 * @param {string} prefix 名前の接頭辞（javavisualizer-dom-base- など）
 * @param {(pid: number) => boolean} alive
 */
export function staleTempDirs(dirs, prefix, alive) {
  return [...new Set(dirs)].filter(dir => {
    const name = basename(dir);
    if (!name.startsWith(prefix)) return false;
    const m = /^(\d+)-/.exec(name.slice(prefix.length));
    return !(m && alive(Number(m[1])));
  });
}

/** プロセスが動いているか（ほかの利用者のプロセスは EPERM で、動いている） */
export const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/**
 * リポジトリ root の、前の回が残した prefix の作業ツリー・ディレクトリを片付ける（git の作業ツリーの一覧と /tmp の両方を見る。
 * そのあと git worktree prune）。片付けたものを返す
 */
export function removeStaleWorktrees(root, prefix, alive = isAlive) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const listed = [...git('worktree', 'list', '--porcelain').matchAll(/^worktree (.+)$/gm)].map(m => m[1]);
  const inTmp = readdirSync(tmpdir()).filter(n => n.startsWith(prefix)).map(n => join(tmpdir(), n));
  const stale = staleTempDirs([...listed, ...inTmp], prefix, alive);
  for (const dir of stale) {
    try { git('worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); }
  }
  git('worktree', 'prune');
  return stale;
}
