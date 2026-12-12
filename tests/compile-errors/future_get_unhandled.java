// ADR-023 段階 2：Future.get は検査例外 ExecutionException を投げうる
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws InterruptedException {
        ExecutorService ex = Executors.newFixedThreadPool(1);
        Future<Integer> f = ex.submit(() -> 1);
        System.out.println(f.get());
        ex.shutdown();
    }
}
