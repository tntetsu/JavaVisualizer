// ADR-023 段階 2：submit(() -> Thread.sleep(10)) は本体が値を返さないので Runnable。run() は検査例外を投げられない
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws Exception {
        ExecutorService ex = Executors.newFixedThreadPool(1);
        ex.submit(() -> Thread.sleep(10));
        ex.shutdown();
    }
}
