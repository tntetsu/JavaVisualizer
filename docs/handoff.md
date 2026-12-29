# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-29。`@Override` の検査・二重の宣言の検査・`getClass()`（ADR-029）を実装した。版は 0.1.9。push・Release・公開は許可をもらった。確認を流している）

### 今の状態

- 田中さんの依頼：「@Override の検査と getClass() を先に進めてください」（0.1.8 で「直していない抜け」と報告した 5 つのうちの 2 つ。同じメソッドの二重定義の検査も一緒に入れた）
- **実装**：[ADR-029](adr/ADR-029-override-and-getclass.md)。検査は `check.js` の `checkOverrideMark`・`checkDuplicates`、`getClass()` の値は `interpreter.js` の `classValue`。画面では `class Main$Dog` の 1 語
- **一緒に直した元からの誤り**：自作のクラスの中で継いだメソッド（`hashCode()`・`getMessage()`）を受け手なしで呼ぶとエラー、`super.toString()` が止まらない、`hashCode()` を書き換えたときの `println`、`compareTo(Object)` だけの `Comparable<C>`、2 段に継いだ例外の `super(m)` の直後の外側の `this` の表示
- **題材**：`tests/cases/{get_class,override_marks,inherited_object_methods}.java`、誤りは `tests/compile-errors/{override_*,duplicate_*,getclass_*,anon_override_typo,anon_duplicate_method,comparable_object_arg}.java`。どれも本物と一致
- **確認**：3 つの確認と `npm run test:alone` は通った（表示は 35 本・2485 件同じ、わざと壊す確認（mutation）は新しい 5 通りを含む 65 通りをすべて見つけた）。0.1.8 のライブラリとの比較（`compare-lib-release.mjs`）で違うのは、新しく足した題材 2 本だけ
- **push していないコミット**：`2c326ea`（引継ぎ。前の作業の分）と、今回のコミット

### 次にやること

1. 田中さん「確認が通ったらコミットして、push・0.1.9 の Release・公開まで進めてください」（許可は 0.1.9 の分だけ）：push → CI の build → Release `java-interpreter-v0.1.9` → 公開（手動の実行）→ 公開版の確認
2. 公開の後：クラスリテラル（`Dog.class`）と `Objects.hash`（田中さん「公開が済んだら、残りの抜けのクラスリテラルと Objects.hash を進めてください」。「クラスリテラルと Objects.hash も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
3. その次：ラムダ式のキャスト（`(Runnable) () -> { }` が `ClassCastException`）と、`Iterable` にラムダ式を入れられないの（田中さん「ラムダ式のキャストと Iterable へのラムダ式も続けて進めてください」。「ラムダ式のキャストと Iterable の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
4. その次：代入先からの総称メソッドの型引数の推論（`Comparator<String> c = rev();` で `rev` が `<T extends Comparable<T>>` のとき。田中さん「残りの抜けの総称メソッドの型引数の推論も続けて進めてください」。「型引数の推論の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
5. その次：`T extends List<…>` の値のメソッド（田中さん「T extends List<…> の値のメソッドも続けて進めてください」。「T extends List<…> の分も、確認が通ったら公開まで進めてください」。この分の push・Release・公開も許可をもらった）
6. その次：台帳 XR-074 の Java の分（未対応を書き間違いのように知らせる。田中さん「XR-074 の Java の分も続けて進めてください」。前の「今回は扱いません」はこれで終わり。「XR-074 の分も、確認が通ったら公開と台帳の push まで進めてください」。この分の push・Release・公開・台帳の push も許可をもらった）
7. 画面の新しいタグ `multilang-2026.12.15` は Java の画面に違いがないので、次に画面のタグを上げるときに一緒に

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）・Release の作成は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- 共有のリポジトリ（agentic-coding-notes・作業ブランチ）でのコミットは、自分が変えたファイルを名指しして `git add` する
- 台帳の例は自作なのでテストに使える。Rosetta Code のソース（GFDL）は写さない。`../Visualizers-papers/evaluation/unseen` は見ない
