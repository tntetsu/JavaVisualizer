// ADR-023 段階 2：submit の Callable・Future.get・仕事の中の例外は get で ExecutionException（getCause）・shutdown の後の submit・awaitTermination
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws InterruptedException {
        ExecutorService ex = Executors.newFixedThreadPool(2);
        Future<Integer> ok = ex.submit(() -> 6 * 7);
        Future<Integer> bad = ex.submit(() -> {
            if (true) throw new IllegalStateException("bad");
            return 1;
        });
        try {
            System.out.println(ok.get());
            System.out.println(bad.get());
        } catch (ExecutionException e) {
            System.out.println("EE: " + e.getMessage());
            System.out.println("cause: " + e.getCause());
            System.out.println(e.getCause() instanceof IllegalStateException);
        }
        System.out.println(bad.isDone());
        ex.shutdown();
        try {
            ex.submit(() -> 1);
        } catch (RejectedExecutionException e) {
            System.out.println("rejected");
        }
        System.out.println(ex.awaitTermination(5, TimeUnit.SECONDS) + " " + ex.isTerminated());
    }
}
