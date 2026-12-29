# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-29。0.1.9〜XR-074 の続きの作業の途中。0.1.9 は公開まで済み、0.1.10 は確認中）

### 今の状態

- **許可**：下の「次にやること」の 1〜5 は、どれも田中さんから、確認が通ったら push・Release・公開まで進める許可をもらっている（XR-074 は台帳の push も）。1 版ずつ、公開版を確かめてから次へ。確認が落ちた・意図しない違いが出たときは、止めて知らせる
- **0.1.9**（`6cd5498`。`@Override`・二重の宣言の検査・`getClass()`。[ADR-029](adr/ADR-029-override-and-getclass.md)）：CI run 52422410615 の build 成功、Release `java-interpreter-v0.1.9`、公開 run 52423140335 は build・deploy とも成功。公開版の `lib/java-interpreter-0.1.9.js` が Release と同じ、最新も 0.1.9
  - 一緒に直した元からの誤り：継いだメソッドの受け手なしの呼び出し、`super.toString()` が止まらない、`hashCode()` を書き換えたときの `println`、`compareTo(Object)` だけの `Comparable<C>`、2 段に継いだ例外の `super(m)` の直後の外側の `this`
- **0.1.10**（クラスリテラル・`java.util.Objects`。[ADR-030](adr/ADR-030-class-literals-and-objects.md)）：実装・題材・文書は済み。題材は `tests/cases/{class_literals,class_literal_lock,objects_methods,uncaught_require_non_null}.java`、誤りは `tests/compile-errors/{class_literal_*,objects_*}.java`。関わるテストはすべて本物と一致。いつもの確認（3 つの確認・`test:alone`・0.1.9 との比較）は通った（表示は 35 本・2485 件同じ、違うのは足した題材 4 本だけ）。コミットして、push → CI → Release → 公開へ
- **次の版の下調べ（まだ書いていない）**：0.1.11 は、`checkFn` でラムダ式に入れる先のインターフェースの印を付け、`instanceOf`・キャストがそれを見る。`Iterable` は `fiDescriptor` に足し、拡張 `for`・`forEach` は `forOfIterable` を通す。0.1.12 は、`inferDiamond` と同じ所で総称メソッドの呼び出しに代入先の型を渡し、`instMethod` で決まらなかった型パラメータを戻り値の型から決める。0.1.13 は `check.js` の型パラメータの値のメソッド（境界が組み込みの型のとき）
- Release の手順：`node scripts/build-lib.mjs --release`（作業ツリーがきれいなとき）→ `gh release create` → `gh workflow run deploy.yml --ref main`

### 次にやること

1. **進行中（0.1.10）**：クラスリテラル（`Dog.class`）と `Objects.hash`（田中さん「公開が済んだら、残りの抜けのクラスリテラルと Objects.hash を進めてください」。「クラスリテラルと Objects.hash も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
2. その次（0.1.11）：ラムダ式のキャスト（`(Runnable) () -> { }` が `ClassCastException`）と、`Iterable` にラムダ式を入れられないの（田中さん「ラムダ式のキャストと Iterable へのラムダ式も続けて進めてください」。「ラムダ式のキャストと Iterable の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
3. その次（0.1.12）：代入先からの総称メソッドの型引数の推論（`Comparator<String> c = rev();` で `rev` が `<T extends Comparable<T>>` のとき。田中さん「残りの抜けの総称メソッドの型引数の推論も続けて進めてください」。「型引数の推論の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
4. その次（0.1.13）：`T extends List<…>` の値のメソッド（田中さん「T extends List<…> の値のメソッドも続けて進めてください」。「T extends List<…> の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
5. その次（0.1.14）：台帳 XR-074 の Java の分（未対応を書き間違いのように知らせる。田中さん「XR-074 の Java の分も続けて進めてください」。前の「今回は扱いません」はこれで終わり。「XR-074 の分も、確認が通ったら公開と台帳の push まで進めてください」。この分の push・Release・公開・台帳の push も許可をもらった）
6. XR-074 まで済んだら、0.1.9 からの全体の結果をまとめて田中さんに報告する（田中さんの依頼）。1 版ずつ、公開版を確かめてから次に進む
7. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 台帳の例は自作なのでテストに使える。Rosetta Code のソース（GFDL）は写さない。`../Visualizers-papers/evaluation/unseen` は見ない
