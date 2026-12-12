// ADR-023 段階 2：Executors・ExecutorService は java.util.concurrent の import が要る
import java.util.*;
public class Main {
    public static void main(String[] args) {
        ExecutorService ex = Executors.newFixedThreadPool(2);
        ex.shutdown();
    }
}
