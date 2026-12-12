// ADR-023 段階 2：try (ExecutorService …) の終わりの close() は、プールの仕事がみな終わるまで待つ。
// 仕事の長さ（sleep）を変えて、どのスレッドがどの仕事を受け取るかを本物でも決まる形にした（1・3 が thread-1、2・4 が thread-2）
import java.util.*;
import java.util.concurrent.*;
public class Main {
    static int square(int x) { return x * x; }
    public static void main(String[] args) throws Exception {
        List<Future<Integer>> fs = new ArrayList<>();
        try (ExecutorService ex = Executors.newFixedThreadPool(2)) {
            for (int i = 1; i <= 4; i++) {
                int n = i;
                fs.add(ex.submit(() -> {
                    Thread.sleep(n * 30);
                    return square(n);
                }));
            }
        }
        int sum = 0;
        for (Future<Integer> f : fs) sum += f.get();
        System.out.println(sum);
    }
}
