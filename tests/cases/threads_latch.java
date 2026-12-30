// ADR-023 段階 2：CountDownLatch：countDown で 0 になるまで await で待つ・getCount・await(時間, 単位)
import java.util.concurrent.*;
public class Main {
    static int done = 0;
    static final Object LOCK = new Object();
    public static void main(String[] args) throws InterruptedException {
        CountDownLatch latch = new CountDownLatch(3);
        for (int i = 0; i < 3; i++) {
            int id = i;
            new Thread(() -> {
                try { Thread.sleep(2000 + 300 * id); } catch (InterruptedException e) { }
                synchronized (LOCK) { done++; }
                System.out.println("worker " + id + " done");
                latch.countDown();
            }).start();
        }
        System.out.println("waiting " + latch.getCount());
        latch.await();
        System.out.println("all done " + latch.getCount() + " " + done);
        System.out.println(latch.await(1, TimeUnit.SECONDS));
    }
}
