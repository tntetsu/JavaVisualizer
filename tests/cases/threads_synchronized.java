// ADR-023：synchronized のメソッド・static synchronized・synchronized の文（入り直し）・AtomicInteger
// スレッドが書き換える物は static フィールドに置く（main の変数から指すと、本物では割り込みの順で見える中身が変わり、変数の状態を比べられない）
import java.util.concurrent.atomic.AtomicInteger;

public class Main {
    static int total = 0;
    static AtomicInteger hits = new AtomicInteger(10);
    static Counter c = new Counter();
    static final Object lock = new Object();
    static int[] box = {0};

    static synchronized void addTotal(int n) { total += n; }

    static class Counter {
        private int count = 0;
        synchronized void inc() { count++; }
        synchronized void incTwice() { inc(); inc(); }   // 同じスレッドは鍵に入り直せる
        int get() { synchronized (this) { return count; } }
    }

    public static void main(String[] args) throws InterruptedException {
        Runnable task = () -> {
            for (int i = 0; i < 5; i++) {
                c.inc();
                c.incTwice();
                addTotal(i);
                hits.incrementAndGet();
                synchronized (lock) { box[0] += 2; }
            }
        };
        Thread t1 = new Thread(task);
        Thread t2 = new Thread(task);
        t1.start();
        t2.start();
        t1.join();
        t2.join();
        System.out.println(c.get() + " " + total + " " + hits.get() + " " + hits + " " + box[0]);
        System.out.println(hits.getAndAdd(5) + " " + hits.addAndGet(5) + " " + hits.compareAndSet(30, 1) + " " + hits.compareAndSet(1, 2) + " " + hits);
        System.out.println(hits.getAndIncrement() + " " + hits.decrementAndGet() + " " + hits.getAndDecrement() + " " + hits.getAndSet(7) + " " + hits.intValue());
        hits.set(-3);
        System.out.println(hits.toString());
    }
}
