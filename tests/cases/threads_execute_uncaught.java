// ADR-023 段階 2：execute の仕事の中の例外は、そのスレッドの例外の 1 行を書き、代わりのスレッド（pool-1-thread-2）が続きの仕事をする
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws InterruptedException {
        ExecutorService ex = Executors.newSingleThreadExecutor();
        ex.execute(() -> System.out.println("1 " + Thread.currentThread().getName()));
        ex.execute(() -> { throw new IllegalStateException("boom"); });
        ex.execute(() -> System.out.println("3 " + Thread.currentThread().getName()));
        ex.shutdown();
        System.out.println(ex.awaitTermination(1, TimeUnit.SECONDS));
    }
}
