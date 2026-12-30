/**
 * build.mjs — JavaVisualizer のビルド
 *
 * JSVisualizer のフロントエンド（js-visualizer、作業ブランチ feature/multilang）を、Java の言語プロファイル
 * （src/lang/java.js）で起動する入口 src/app.js をバンドルし、web/ に出力する。
 *
 * - virtual:java-samples … samples/*.java を組み込みサンプルにする
 * - JSVisualizer の JS プロファイルが import する JS のエンジン（web/interpreter.bundle.js）は、何もしない代わりに差し替える
 *   （Java のサイトには JS のエンジンを含めない。出す名前は画面のソースから集める。engineStub）
 * - codemirror・@codemirror/*・@lezer/{common,highlight,lr} は JSVisualizer 側の 1 か所から解決する
 *   （CodeMirror は同じパッケージが 2 つ読み込まれると動かない）
 * - index.html・style.css は JSVisualizer からコピーし、画面の名前を JavaVisualizer にする
 * - マニュアル（manual/manual.html・manual.en.html と manual/ja・manual/en のスクリーンショット）があれば web/ にコピーする（Phase 4 で作る）
 * - インタープリター単体（ADR-017）：web/lib/ に利用例（lib/example.html）と、今のソースから作った java-interpreter.js を置く（手元の確認用）。
 *   公開のときは、ワークフローが web/lib/ の配布物を Release に出した版に置き換える（scripts/lib-releases.mjs）
 *
 *   node scripts/build.mjs          # web/ にビルド
 *   node scripts/build.mjs --serve  # ビルドして http://127.0.0.1:8124/ で配信
 */
import * as esbuild from 'esbuild';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const JSV = realpathSync(join(ROOT, 'node_modules/js-visualizer'));
const WEB = join(ROOT, 'web');

/**
 * samples/*.java と samples/samples.json（表示名・分類・既定のサンプル）を読む。
 * samples.json に書いていない .java や、.java のない項目があればエラーにする。
 * @returns {{ samples: {id, label, code}[], groups: {label, keys}[], defaultSample: string }}
 */
export function readSamples() {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'samples/samples.json'), 'utf8'));
  const files = readdirSync(join(ROOT, 'samples')).filter(f => f.endsWith('.java')).map(f => f.replace(/\.java$/, '')).sort();
  const labels = new Map(manifest.groups.flatMap(g => g.items));
  const missing = files.filter(id => !labels.has(id));
  const orphan = [...labels.keys()].filter(id => !files.includes(id));
  if (missing.length || orphan.length) {
    throw new Error(`samples/samples.json と samples/*.java が食い違っています（未登録: ${missing.join(', ') || 'なし'}、ファイルなし: ${orphan.join(', ') || 'なし'}）`);
  }
  return {
    samples: files.map(id => ({ id, label: labels.get(id), code: readFileSync(join(ROOT, 'samples', `${id}.java`), 'utf8') })),
    groups: manifest.groups.map(g => ({ label: g.label, keys: g.items.map(([id]) => id) })),
    defaultSample: manifest.default,
  };
}

/**
 * JS のエンジン（web/interpreter.bundle.js）の代わりに入れるもの（HAR-018。Cpp-HAR-038 の追記を写す、台帳 XR-036）。
 * 画面のソース（dir の下の .js。入れ子のディレクトリも）がエンジンから import する名前を集め、すべて何もしない形で出す。
 * 名前を手で書いていたときは、JS の言語プロファイルが新しい名前（describeValue・flowOf）を読むようになって、ビルドが落ちた
 * （JSVisualizer の a88ca48。JSInterpreter の Phase 5）。大文字で始まる名前はクラス（ExecutionError は instanceof で
 * 使うので Error を継ぐ）、ほかは undefined を返す関数。Java の画面は JS の言語プロファイルを使わないので、表示は変わらない
 */
export function engineStub(dir) {
  const names = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else if (e.name.endsWith('.js')) {
        const text = readFileSync(join(d, e.name), 'utf8');
        for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"][^'"]*interpreter\.bundle\.js['"]/g)) {
          for (const part of m[1].split(',')) {
            const name = part.trim().split(/\s+as\s+/)[0];
            if (name) names.add(name);
          }
        }
      }
    }
  };
  walk(dir);
  return [...names].sort().map(n => /^[A-Z]/.test(n)
    ? `export class ${n}${/Error$/.test(n) ? ' extends Error' : ''} {}\n`
    : `export const ${n} = () => undefined;\n`).join('');
}

const javaVisualizerPlugin = {
  name: 'java-visualizer',
  setup(build) {
    // 組み込みサンプル
    build.onResolve({ filter: /^virtual:java-samples$/ }, () => ({ path: 'java-samples', namespace: 'virtual' }));
    build.onLoad({ filter: /.*/, namespace: 'virtual' }, () => {
      const { samples, groups, defaultSample } = readSamples();
      const map = Object.fromEntries(samples.map(s => [s.id, { label: s.label, code: s.code }]));
      return {
        contents: `export const SAMPLES = ${JSON.stringify(map)};\n`
          + `export const SAMPLE_GROUPS = ${JSON.stringify(groups)};\n`
          + `export const DEFAULT_SAMPLE = ${JSON.stringify(defaultSample)};\n`,
        loader: 'js',
      };
    });
    // JS のエンジンは含めない。画面が JS のエンジンから読み込む名前を集めて、すべて何もしない形で出す（HAR-018。Cpp-HAR-038）
    build.onResolve({ filter: /interpreter\.bundle\.js$/ }, () => ({ path: 'js-engine-stub', namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: engineStub(join(JSV, 'src')), loader: 'js' }));
    // CodeMirror と Lezer の共有パッケージは JSVisualizer 側から解決する
    build.onResolve({ filter: /^(codemirror|@codemirror\/(state|view|language|autocomplete|commands|lint|search)|@lezer\/(common|highlight|lr))$/ }, async (args) => {
      if (args.pluginData?.dedupe) return undefined;
      const r = await build.resolve(args.path, { kind: args.kind, resolveDir: JSV, pluginData: { dedupe: true } });
      return r.errors.length ? undefined : { path: r.path };
    });
  },
};

/**
 * 画面のテスト・撮影（scripts/lib/java-page.mjs）が置いた一時的な JSON（web/samples/_shot-<pid>-<n>.json）のうち、
 * 置いたプロセスがもう動いていないものを消す（強制終了で残ったものが、公開の成果物に載らないように。台帳 XR-077）。
 * 動いているプロセスのものは、並んで流れているテストのものなので残す
 */
function removeStaleShots() {
  for (const f of readdirSync(join(WEB, 'samples'))) {
    const pid = Number(f.match(/^_shot-(\d+)-\d+\.json$/)?.[1]);
    if (!pid) continue;
    try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') rmSync(join(WEB, 'samples', f), { force: true }); }
  }
}

export async function build() {
  mkdirSync(join(WEB, 'samples'), { recursive: true });
  removeStaleShots();
  const html = readFileSync(join(JSV, 'web/index.html'), 'utf8')
    .replace('<title>JSVisualizer</title>', '<title>JavaVisualizer</title>')
    .replace('<h1 class="app-title">JSVisualizer</h1>', '<h1 class="app-title">JavaVisualizer</h1>');
  writeFileSync(join(WEB, 'index.html'), html);
  copyFileSync(join(JSV, 'web/style.css'), join(WEB, 'style.css'));
  // マニュアル（manual/ が元。「使い方」のボタンが web/manual.html・manual.en.html を開く）
  for (const f of ['manual.html', 'manual.en.html']) if (existsSync(join(ROOT, 'manual', f))) copyFileSync(join(ROOT, 'manual', f), join(WEB, f));
  for (const lang of ['ja', 'en']) {
    if (existsSync(join(ROOT, 'manual', lang))) cpSync(join(ROOT, 'manual', lang), join(WEB, 'manual', lang), { recursive: true });
  }

  // ?exercise= / ?code= で読める形でもサンプルを書き出す（確認用）
  const { samples } = readSamples();
  writeFileSync(join(WEB, 'samples/java.json'), JSON.stringify({ title: 'Java サンプル', codes: samples.map(s => ({ title: s.id, code: s.code })) }, null, 2));
  for (const s of samples) writeFileSync(join(WEB, `samples/${s.id}.json`), JSON.stringify({ title: s.id, code: s.code }));

  // インタープリター単体（ADR-017）
  mkdirSync(join(WEB, 'lib'), { recursive: true });
  copyFileSync(join(ROOT, 'lib/example.html'), join(WEB, 'lib/example.html'));
  const { buildLib } = await import('./build-lib.mjs');
  const { cli } = await buildLib({ outDir: join(WEB, 'lib') });
  rmSync(cli);   // CLI は Pages に置かない（Release に付ける）

  await esbuild.build({
    entryPoints: [join(ROOT, 'src/app.js')],
    bundle: true,
    format: 'esm',
    outfile: join(WEB, 'app.bundle.js'),
    plugins: [javaVisualizerPlugin],
    logLevel: 'warning',
  });
  return samples;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await build();
  console.log('built web/');
  if (process.argv.includes('--serve')) {
    // ふさがっていたら次のポート（Cpp-HAR-023）
    const { serveFree } = await import('./lib/serve-free.mjs');
    const { port } = await serveFree({ servedir: WEB, host: '127.0.0.1', port: 8124 });
    console.log(`http://127.0.0.1:${port}/`);
  }
}
