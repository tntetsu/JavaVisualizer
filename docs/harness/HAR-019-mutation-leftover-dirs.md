# HAR-019: わざと壊す確認（mutation）を止めると、テストの子のプロセスが動き続け、一時的な作業ツリーが残る（Cpp-HAR-037 を写す。台帳 XR-035）

- 日付: 2026-12-07
- 状態: 済み

## 起きた失敗

JSInterpreter（feature/js-lezer）の HAR-004 で、SIGKILL で止められたわざと壊す確認の一時的な作業ツリーが 18 個残っていた。CppVisualizer で調べると、別の形で 4 つ残っていた（Cpp-HAR-037）：

- テストを止めるとき（シグナルの片付け・10 分の時間切れ）、`node --test` の親だけを `SIGKILL` で止めていた。子のテストのプロセスが動き続け、消した後の作業ツリーに本物の結果のキャッシュ（`tests/.cache/`）を書いて、ディレクトリを作り直していた（時間切れのときは CPU も使い続ける）
- わざと壊す確認そのものが SIGKILL で止められると、`exit` の片付けが動かない

このリポジトリの作りも同じだった（`p.kill('SIGKILL')` で親だけを止める・作業ツリーの名前に作ったプロセスの番号がない）。2026-12-07 の時点で `/tmp/javav-mutation-*` と git の作業ツリーの一覧に残りはなかったが、**親がいなくなったまま 7 日動いていた、このリポジトリのテストの java が 2 組あった**（2026-11-30 14:08・14:10 に起動した `java tests/tools/TraceStates.java tests/cases/scanner_lines.java` と、JDI が起動した対象のプログラムの JVM）。同じ形（親だけが止まり、子と孫が残る）でできた残りと読める。Java のテストは、本物の Java（`java`・`javac`）と JDI の道具を子・孫のプロセスで動かすので、親だけを止めると JVM が残る。

## 変えた仕組み（Cpp-HAR-037 と同じ）

- `scripts/mutation-check.mjs`：
  - テストを自分のプロセスグループで動かし（`spawnGroup`。`detached`）、止めるときはグループごと止める（`killGroup`。`process.kill(-pid)`）。時間切れ・シグナルの片付けの両方。テストは java を `detached` なしで起動するので、java・JDI の対象の JVM も同じグループに入って一緒に止まる
  - 作業ツリーの名前に作ったプロセスの番号を入れ（`javav-mutation-<pid>-…`）、起動のときに、番号のプロセスがもういない（または番号のない古い名前の）作業ツリー・ディレクトリを片付ける（`staleMutationDirs`。git の作業ツリーの一覧と `/tmp` の両方を見る。そのあと `git worktree prune`）
- `tests/harness.test.js`：片付ける・残すものの選び方と、グループごと止まること。後者は Cpp の `sleep` の代わりに、テストと同じ形（node → `java tests/tools/TraceStates.java`（JDI）→ 対象のプログラムの JVM）を作り、止めた後にグループのプロセスが 1 つも残らないことを見る（約 7 秒）。親だけを止める形に手で戻すと「子・孫のプロセスが残った」で失敗することを確かめた
- わざと壊す確認に 2 通り（前の回の残りを片付けない・親だけを止める）。壊す場所の文字列は、表と同じファイルにあるので `' + '` で分けて書く

JSInterpreter の呼びかけのもう 1 つ（本物を子プロセスで動かすときに、カバレッジの設定 `NODE_V8_COVERAGE` が渡って結果が変わらないか）は、このリポジトリには当たらない。本物は `java`・JDI で、Node ではない。

## 確かめ方

- `node --test tests/harness.test.js`
- `npm run mutation:check`：流した後に新しい残りがないこと（`ls -d /tmp/javav-mutation-*`・`git worktree list`）。2026-12-07：引数なしで、変わった 35 通り（66 通りのうち。`tests/harness.test.js` を変えたので、それを使う通りすべて）をすべて見つけた（4 つ並べ、`coverage:check`・`test:dom` と同時に流した）。流した後に残りはなかった
- `npm run coverage:check`：通過（行 99.1%・分岐 90.2%。通っていない 56 行はすべて理由つき）
- 残っていた親のいない java の 4 つのプロセスは、利用者の確認を取って止めた
