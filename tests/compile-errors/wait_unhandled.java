// ADR-023 段階 2：wait は検査例外 InterruptedException を投げうる
public class Main {
    public static void main(String[] args) {
        Object lock = new Object();
        synchronized (lock) {
            lock.wait();
        }
    }
}
