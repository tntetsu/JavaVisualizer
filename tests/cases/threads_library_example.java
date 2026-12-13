public class Main {
    static int safe = 0;
    static int unsafe = 0;

    static synchronized void inc() {
        safe++;
    }

    public static void main(String[] args) throws InterruptedException {
        Thread a = new Thread(() -> { for (int i = 0; i < 3; i++) { inc(); unsafe++; } });
        Thread b = new Thread(() -> { for (int i = 0; i < 3; i++) { inc(); unsafe++; } });
        a.start();
        b.start();
        a.join();
        b.join();
        System.out.println(safe);
        Thread c = new Thread(() -> { throw new IllegalStateException("boom"); });
        c.start();
        c.join();
        System.out.println("done " + c.isAlive());
    }
}
