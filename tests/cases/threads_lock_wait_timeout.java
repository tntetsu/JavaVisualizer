// ADR-023 段階 2：ほかのスレッドが持つ ReentrantLock を待つ、wait(ミリ秒) の時間切れ（鍵が空き・ほかが持つ）、Future・ReentrantLock の toString
import java.util.concurrent.*;
import java.util.concurrent.locks.*;
public class Main {
    static final ReentrantLock lock = new ReentrantLock();
    static final Object M = new Object();
    static int x = 0;
    static String tail(Object o) {
        String s = o.toString();
        return s.substring(s.indexOf('['));
    }
    public static void main(String[] args) throws Exception {
        Thread holder = new Thread(() -> {
            lock.lock();
            try {
                Thread.sleep(200);
                x = 1;
            } catch (InterruptedException e) {
                System.out.println("interrupted");
            } finally {
                lock.unlock();
            }
        });
        holder.start();
        Thread.sleep(50);
        System.out.println(tail(lock));
        lock.lock();
        System.out.println("got " + x);
        lock.unlock();
        System.out.println(tail(lock));
        holder.join();
        synchronized (M) {
            M.wait(30);
            System.out.println("timeout 1");
        }
        Thread t2 = new Thread(() -> {
            synchronized (M) {
                try {
                    M.wait(50);
                } catch (InterruptedException e) {
                    System.out.println("interrupted");
                }
                System.out.println("t2 back");
            }
        });
        t2.start();
        Thread.sleep(20);
        synchronized (M) {
            Thread.sleep(200);
            System.out.println("main releases");
        }
        t2.join();
        ExecutorService ex = Executors.newSingleThreadExecutor();
        Future<Integer> ok = ex.submit(() -> 1);
        Future<Integer> bad = ex.submit(() -> {
            if (true) throw new IllegalStateException("bad");
            return 2;
        });
        ok.get();
        try {
            bad.get();
        } catch (ExecutionException e) {
            System.out.println("failed");
        }
        System.out.println(tail(ok));
        System.out.println(tail(bad));
        ex.shutdown();
    }
}
