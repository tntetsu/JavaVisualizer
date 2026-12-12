// スレッド：start() で動かし、join() で終わりを待つ。sleep で眠ると、ほかのスレッドが動く
// synchronized のメソッドには、1 つのスレッドずつしか入れない
public class Main {
    static int unsafeCount = 0;   // 2 つのスレッドが同期なしで書き換える（データ競合の候補 ⚠）
    static int safeCount = 0;     // synchronized のメソッドの中だけで書き換える

    static synchronized void addSafe() {
        safeCount++;
    }

    static void pause(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            System.out.println("interrupted");
        }
    }

    static void work(int times) {
        for (int i = 0; i < times; i++) {
            unsafeCount++;
            addSafe();
            pause(10);
        }
    }

    public static void main(String[] args) throws InterruptedException {
        Thread a = new Thread(() -> work(3));
        Thread b = new Thread(() -> work(3));
        a.start();
        b.start();
        System.out.println("started " + a.getName() + " and " + b.getName());
        a.join();
        b.join();
        System.out.println("safeCount = " + safeCount);
    }
}
