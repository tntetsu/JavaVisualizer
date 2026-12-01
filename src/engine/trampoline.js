/**
 * trampoline.js — 評価器の駆動役（トランポリン。ADR-013。GoVisualizer の ADR-005 の写し、台帳 XR-018）
 *
 * 評価器の関数（interpreter.js の evaluate・callMethod など）はジェネレーター関数で、子の評価を `yield 子のジェネレーター`
 * で駆動役に渡す。駆動役は、ジェネレーターのスタックを JS の配列で持つので、Java の再帰が深くなっても JS のスタックは
 * 深くならない（前は、Java の呼び出し 1 段に JS の関数が数十段積まれ、正しい再帰が 200 段ほどで止まった）。
 *
 * 組み込みのメソッドから利用者のコードを呼び戻す所（toString・equals・compareTo・hashCode、forEach・sort がラムダ式を
 * 呼ぶ所）は、駆動役を入れ子に回す（drive をもう 1 つ。深さはその呼び戻しの入れ子の数だけ）。
 */

/** ジェネレーター（の実行中の物）か */
export const isGenerator = (v) => v !== null && typeof v === 'object' && typeof v.next === 'function' && typeof v.throw === 'function';

/**
 * ジェネレーター gen を最後まで動かして、戻り値を返す。子のジェネレーターが投げた例外は、親のジェネレーターの中へ投げ直す
 * （親の try・catch・finally が普通の関数の呼び出しと同じに働く）
 * @param {Generator} gen
 */
export function drive(gen) {
  const stack = [gen];
  let val, err, hasErr = false;
  for (;;) {
    const top = stack[stack.length - 1];
    let r;
    try {
      if (hasErr) { hasErr = false; r = top.throw(err); err = undefined; }
      else r = top.next(val);
    } catch (e) {
      stack.pop();
      if (!stack.length) throw e;
      hasErr = true; err = e; val = undefined;
      continue;
    }
    if (r.done) {
      // ジェネレーターを値として返した：呼ぶ所の yield の付け忘れ（return f(…) と書いた）。黙って続けずに止める（CppVisualizer の写し）
      if (isGenerator(r.value)) {
        hasErr = true; err = new Error('評価器の誤り：yield の付け忘れ（ジェネレーターを値として返した）');
        stack.pop(); if (!stack.length) throw err;
        continue;
      }
      stack.pop();
      if (!stack.length) return r.value;
      val = r.value;
      continue;
    }
    // ジェネレーターでない物を yield した（yield の付け過ぎ）
    if (!isGenerator(r.value)) { hasErr = true; err = new Error('評価器の誤り：ジェネレーターでない物を yield した'); continue; }
    val = undefined;
    stack.push(r.value);
  }
}
