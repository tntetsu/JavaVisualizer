// ADR-023 段階 2：wait／notifyAll の生産者と消費者（容量 1 なので交互に動く順が同期で決まる）・鍵を持たない notify
import java.util.*;
public class Main {
    static final Deque<Integer> queue = new ArrayDeque<>();
    static final int CAP = 1;
    public static void main(String[] args) throws InterruptedException {
        Thread producer = new Thread(() -> {
            for (int i = 1; i <= 5; i++) {
                synchronized (queue) {
                    while (queue.size() == CAP) {
                        try { queue.wait(); } catch (InterruptedException e) { return; }
                    }
                    queue.addLast(i);
                    System.out.println("put " + i + " " + queue);
                    queue.notifyAll();
                }
            }
        });
        Thread consumer = new Thread(() -> {
            for (int i = 1; i <= 5; i++) {
                synchronized (queue) {
                    while (queue.isEmpty()) {
                        try { queue.wait(); } catch (InterruptedException e) { return; }
                    }
                    int v = queue.removeFirst();
                    System.out.println("take " + v + " " + queue);
                    queue.notifyAll();
                }
            }
        });
        producer.start();
        consumer.start();
        producer.join();
        consumer.join();
        Object o = new Object();
        try { o.notify(); } catch (IllegalMonitorStateException e) { System.out.println(e.getMessage()); }
    }
}
