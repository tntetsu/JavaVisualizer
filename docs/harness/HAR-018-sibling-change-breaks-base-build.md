# HAR-018: 画面の作業ブランチが変わると、ビルドと test:dom の比べる相手のビルドが落ちる（Cpp-HAR-038 とその追記を写す。台帳 XR-036）

- 日付: 2026-12-07
- 状態: 済み

## 起きた失敗

画面の作業ブランチ（`../JSVisualizer-multilang`）で、JSInterpreter の Phase 5 の 5-2（JS の画面を新しいエンジンに置き換える。JSVisualizer の `a88ca48`）がコミットされた。JS の言語プロファイル `src/lang/javascript.js` が、新しいエンジンの `describeValue`・`flowOf` も読み込むようになった。

このリポジトリの手元のビルドは、画面を作業ツリーのまま読む（`file:` の参照）。JS のエンジンは Java の画面に要らないので、代わりに何もしないもの（stub）を入れていて、そこが出す名前は `JSDebugger`・`ExecutionError` の 2 つだけだった。そのため `node scripts/build.mjs` が、esbuild が 2 つの名前を見つけられずに落ちていた（2026-12-07 に確かめた）。`test:dom` は比べる相手（HEAD）を HEAD の `scripts/build.mjs` でビルドするので、stub を直しても、比べる相手のビルドが同じ理由で落ちる。

CI は画面をタグで取るので、まだ起きていない。画面のタグを上げたときに同じことが起きる。

## 変えた仕組み（CppVisualizer の HAR-038 の追記の形）

CppVisualizer は初め stub に 2 つの名前を手で足したが、JSInterpreter の Phase 5 の 5-3 で JS の言語プロファイルが読む名前がまた増えるかもしれないので、名前を集める形に直した（Cpp-HAR-038 の追記）。こちらは初めからその形で写した。

- `scripts/build.mjs`：`engineStub(dir)` が、画面のソース（`node_modules/js-visualizer/src` の下の `.js`。入れ子のディレクトリも）が `interpreter.bundle.js` から import する名前を集め（`as` の別名は元の名前に）、すべて何もしない形で出す。大文字で始まる名前はクラス（`…Error` は `Error` を継ぐ。`instanceof` で使うため）、ほかは `undefined` を返す関数。Java の画面は JS の言語プロファイルを使わないので、表示は変わらない
- `scripts/capture-dom.mjs`（`test:dom`）：比べる相手を比べる相手の `scripts/build.mjs` でビルドできないときだけ、今の `scripts/build.mjs` を写してビルドし直し、そのことを表示する。エンジン・言語プロファイル・サンプルは比べる相手のまま
- `tests/harness.test.js`：入れ子・`as`・ほかの import・`.js` でないファイルを置いた一時的なディレクトリで、出す名前がそろい、読み込めること
- わざと壊す確認に 2 通り（`as` の別名を名前と読む・入れ子のディレクトリを見ない）

## 確かめ方

- `node scripts/build.mjs` が通る（画面の作業ブランチは `5536974`。stub が出す名前は `ExecutionError`・`JSDebugger`・`describeValue`・`flowOf`）
- `npm run test:dom`：「比べる相手の scripts/build.mjs ではビルドできないので、今の scripts/build.mjs でビルドします」と出て、全サンプルの表示が同じ（2026-12-07：比べる相手 HEAD `e41abac`、31 本・2,201 件がすべて同じ）
- `npm run mutation:check`：足した 2 通りを見つけた（結果は HAR-019 の確かめ方）
