// ADR-023 段階 2：Callable を実装したクラス・Callable の変数を submit・get(時間, 単位)
import java.util.concurrent.*;
public class Main {
    static class Task implements Callable<String> {
        private final String name;
        Task(String name) { this.name = name; }
        @Override
        public String call() throws Exception {
            Thread.sleep(10);
            return name.toUpperCase();
        }
    }
    public static void main(String[] args) throws Exception {
        ExecutorService ex = Executors.newFixedThreadPool(1);
        Future<String> f = ex.submit(new Task("hello"));
        Callable<Integer> c = () -> 7;
        Future<Integer> g = ex.submit(c);
        System.out.println(f.get() + " " + g.get(1, TimeUnit.SECONDS));
        ex.shutdown();
    }
}
