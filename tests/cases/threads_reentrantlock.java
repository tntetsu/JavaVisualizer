// ADR-023 段階 2：ReentrantLock（Lock）：lock・unlock・tryLock・getHoldCount、持っていない unlock は IllegalMonitorStateException
import java.util.concurrent.locks.*;
public class Main {
    static int count = 0;
    static final Lock lock = new ReentrantLock();
    public static void main(String[] args) throws InterruptedException {
        Runnable inc = () -> {
            for (int i = 0; i < 3; i++) {
                lock.lock();
                try {
                    count++;
                } finally {
                    lock.unlock();
                }
            }
        };
        Thread a = new Thread(inc), b = new Thread(inc);
        a.start(); b.start();
        a.join(); b.join();
        System.out.println(count);
        ReentrantLock r = new ReentrantLock();
        System.out.println(r.isLocked() + " " + r.tryLock() + " " + r.tryLock() + " " + r.getHoldCount() + " " + r.isHeldByCurrentThread());
        r.unlock(); r.unlock();
        try { r.unlock(); } catch (IllegalMonitorStateException e) { System.out.println("IMSE " + e.getMessage()); }
    }
}
