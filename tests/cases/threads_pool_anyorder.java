// ADR-023 段階 2：プールのスレッドの名前（pool-1-thread-1）・Runnable の submit の get は null（2 つの仕事の出力の順は本物では決まらないので _anyorder）
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws Exception {
        ExecutorService ex = Executors.newFixedThreadPool(2);
        Future<Integer> f = ex.submit(() -> { System.out.println(Thread.currentThread().getName()); return 42; });
        Future<?> g = ex.submit(() -> System.out.println("r " + Thread.currentThread().getName()));
        System.out.println(f.get() + " " + g.get() + " " + f.isDone());
        ex.shutdown();
        System.out.println(ex.awaitTermination(1, TimeUnit.SECONDS) + " " + ex.isShutdown());
    }
}
