import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) {
        ExecutorService ex = Executors.newFixedThreadPool(1);
        ex.submit("task");
        ex.shutdown();
    }
}
