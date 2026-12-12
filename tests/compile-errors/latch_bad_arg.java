// ADR-023 段階 2：CountDownLatch を作るときに渡せるのは int の数だけ
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) {
        CountDownLatch l = new CountDownLatch("3");
    }
}
