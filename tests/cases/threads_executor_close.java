// ADR-023 段階 2：try (ExecutorService …) の終わりの close() は、プールの仕事がみな終わるまで待つ。
// どのスレッドがどの仕事を受け取るかを本物でも決まる形にした：2 だけが長く眠るので、thread-2 は最初に受け取った 2 だけ、1・3・4 は thread-1
// （1・3 と 2・4 に分かれる長さにしたら、CI の遅い機械では本物の受け取り方が変わった）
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
                    Thread.sleep(n == 2 ? 300 : 0);
                    return square(n);
                }));
            }
        }
        int sum = 0;
        for (Future<Integer> f : fs) sum += f.get();
        System.out.println(sum);
    }
}
