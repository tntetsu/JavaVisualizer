// synchronized (Main.class) は、static synchronized のメソッドと同じ鍵（ADR-030）
public class Main {
    static int total = 0;
    static boolean ready = false;
    static synchronized void add(int n) {
        total += n;
        ready = true;
        Main.class.notifyAll();
    }
    public static void main(String[] args) throws InterruptedException {
        Thread t = new Thread(() -> add(5));
        synchronized (Main.class) {
            t.start();
            while (!ready) {
                Main.class.wait();
            }
            total *= 2;
        }
        t.join();
        System.out.println(total);
    }
}
