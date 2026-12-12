// スレッドのプール：submit() で仕事を渡すと、プールのスレッド（pool-1-thread-1…）が受け取って動かす
// Future の get() は、その仕事が終わるまで待って結果を受け取る。最後に shutdown() でプールを閉じる
import java.util.*;
import java.util.concurrent.*;

public class Main {
    static int sumUpTo(int n) throws InterruptedException {
        int sum = 0;
        for (int i = 1; i <= n; i++) {
            sum += i;
        }
        Thread.sleep(n * n * 50);          // 時間のかかる計算のつもり（3 は 450 ms・1 は 50 ms・2 は 200 ms）
        return sum;
    }

    public static void main(String[] args) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Integer>> results = new ArrayList<>();
        int[] inputs = {3, 1, 2};
        for (int n : inputs) {
            results.add(pool.submit(() -> sumUpTo(n)));
        }
        int total = 0;
        for (Future<Integer> f : results) {
            int r = f.get();               // 終わっていなければ、ここで待つ
            System.out.println("result " + r);
            total += r;
        }
        pool.shutdown();
        System.out.println("total = " + total);
    }
}
