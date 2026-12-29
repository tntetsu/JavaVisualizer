# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-29。0.1.9〜XR-074 の続きの作業の途中。0.1.13 まで公開済み、0.1.14 は確認中）

### 今の状態

- **許可**：下の「次にやること」の 1〜3 は、どれも田中さんから、確認が通ったら push・Release・公開まで進める許可をもらっている（XR-074 は台帳の push も）。1 版ずつ、公開版を確かめてから次へ。確認が落ちた・意図しない違いが出たときは、止めて知らせる
- **0.1.9**（`6cd5498`。`@Override`・二重の宣言の検査・`getClass()`。[ADR-029](adr/ADR-029-override-and-getclass.md)）：CI run 52422410615 の build 成功、Release `java-interpreter-v0.1.9`、公開 run 52423140335 は build・deploy とも成功。公開版の `lib/java-interpreter-0.1.9.js` が Release と同じ、最新も 0.1.9
  - 一緒に直した元からの誤り：継いだメソッドの受け手なしの呼び出し、`super.toString()` が止まらない、`hashCode()` を書き換えたときの `println`、`compareTo(Object)` だけの `Comparable<C>`、2 段に継いだ例外の `super(m)` の直後の外側の `this`
- **0.1.10**（`6ad468a`。クラスリテラル・`java.util.Objects`。[ADR-030](adr/ADR-030-class-literals-and-objects.md)）：CI run 52425756447 の build 成功、Release `java-interpreter-v0.1.10`、公開 run 52426070884 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.10
- **0.1.11**（`79a4f9d`。ラムダ式のキャスト・`Iterable` へのラムダ式。[ADR-031](adr/ADR-031-lambda-value-types.md)）：CI run 52427338462 の build 成功、Release `java-interpreter-v0.1.11`、公開 run 52427721848 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.11
- **0.1.12**（`df33b05`。総称メソッドの型引数を代入先から決める。[ADR-032](adr/ADR-032-target-typing.md)）：CI run 52430257824 の build 成功、Release `java-interpreter-v0.1.12`、公開 run 52430512670 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.12。一緒に直した元からの誤り：`List<Number> x = List.of(1, 2.5);`・`Comparable<String> c = "a";` がコンパイルエラーになる
- **0.1.13**（`cb48676`。`T extends List<…>` の値のメソッド。[ADR-033](adr/ADR-033-bounded-by-library-types.md)）：いつもの確認は全部通過、コミット・push 済み。CI run 52432817048 の build 成功、Release `java-interpreter-v0.1.13`、公開 run 52433212926 は build・deploy とも成功。公開版が Release と同じ、最新も 0.1.13
- **0.1.14**（XR-074。[ADR-034](adr/ADR-034-unsupported-names.md)。[Python の ADR-051](../../PyVisualizer/docs/adr/ADR-051-unsupported-names.md) とそろえた文面）：`e.printStackTrace()` など継いだメソッドも知らせる。いつもの確認は全部通過、0.1.13 とのトレースの比べも 314 件同じ。コミットして、push → Release → 公開と進める（済んだかは `git log`・`gh release list`・`gh run list`）。Release の文の下書きは `/tmp/claude-1000/s/584924336201/scratchpad/rel-0.1.14.md`
- Release の手順：`node scripts/build-lib.mjs --release`（作業ツリーがきれいなとき）→ `gh release create` → `gh workflow run deploy.yml --ref main`

### 次にやること

1. **0.1.13**：済み
2. **進行中（0.1.14）**：確認が通ったら、コミット・push・Release・公開。台帳 XR-074 の Java の分（未対応を書き間違いのように知らせる。田中さん「XR-074 の Java の分も続けて進めてください」。前の「今回は扱いません」はこれで終わり。「XR-074 の分も、確認が通ったら公開と台帳の push まで進めてください」。この分の push・Release・公開・台帳の push も許可をもらった）
3. XR-074 まで済んだら、0.1.9 からの全体の結果をまとめて田中さんに報告する（田中さんの依頼）。1 版ずつ、公開版を確かめてから次に進む
4. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 台帳の例は自作なのでテストに使える。Rosetta Code のソース（GFDL）は写さない。`../Visualizers-papers/evaluation/unseen` は見ない
