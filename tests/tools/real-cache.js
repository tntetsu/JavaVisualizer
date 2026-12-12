/**
 * real-cache.js — 本物の Java の結果を tests/.cache/ に残す（CppVisualizer の tests/tools/gcc-oracle.js と同じ考え）
 *
 * 本物の Java の起動は 1 本 0.5〜2 秒かかり、比較テスト（oracle・line-state・npe）は全体で 2 分ほどかかる。
 * わざと壊す確認（scripts/mutation-check.mjs）はテストを何十回も流すので、本物の側の結果を、
 * 「何を・どの道具で・どの JDK で実行したか」のハッシュで残し、同じものは使い回す。
 * エンジンの側は毎回実行する（キャッシュするのは本物の結果だけ）。
 *
 * キーに入れるもの：種類・道具のファイル（TraceStates.java など）の中身・プログラムの中身・入力・java の版。
 * どれかが変われば、本物を実行し直す。消すときは rm -rf tests/.cache（.gitignore に入っている）。
 *
 * CI では、actions/cache でこの置き場を次の実行に引き継ぐ（.github/workflows/deploy.yml。2026-12-13、テストの段階が 5〜8 分かかっていた）。
 * 使った結果は更新の時刻を今にするので、CI はテストの後、この実行で使わなかった古い結果を消してから残す（置き場が太り続けない）。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname;
const CACHE = join(ROOT, 'tests/.cache');

let javaVersion = null;
/** java -version の文面（標準エラーに出る。JDK を入れ替えたら、キャッシュを使わない） */
function javaVersionText() {
  if (javaVersion === null) {
    const r = spawnSync('java', ['-version'], { encoding: 'utf8' });
    javaVersion = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  }
  return javaVersion;
}

/**
 * @param {string} kind  結果の種類（'run'・'trace'・'npe' など）
 * @param {string[]} parts  キーに入れる文字列（道具の中身・プログラムの中身・入力）
 * @param {() => Promise<any>} compute  本物を実行して結果を返す（JSON にできるもの）
 * @param {(r: any) => boolean} [keep]  残してよい結果か（タイムアウトなど、一時的な失敗は残さない）
 */
export async function cachedReal(kind, parts, compute, keep = () => true) {
  const h = createHash('sha256').update(kind).update('\0').update(javaVersionText());
  for (const p of parts) h.update('\0').update(p);
  const file = join(CACHE, `${kind}-${h.digest('hex').slice(0, 32)}.json`);
  if (existsSync(file)) {
    const now = new Date();
    utimesSync(file, now, now);   // 使った印（CI が使わなかった結果を消すため）
    return JSON.parse(readFileSync(file, 'utf8'));
  }
  const result = await compute();
  if (!keep(result)) return result;
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(result));
  return result;
}

/** ファイルの中身（ないときは空） */
export const contentOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

/**
 * 本物の java に渡す VM の設定。-XX:-UsePerfData：性能の記録のファイル（/tmp/hsperfdata_*）を使わない。
 * CI の機械で、同時に動く java とファイルがぶつかると、警告を標準出力に混ぜた（2026-12-13、run 49033852360 の streams_flatmap）
 */
export const JAVA_OPTS = ['-XX:-UsePerfData'];
