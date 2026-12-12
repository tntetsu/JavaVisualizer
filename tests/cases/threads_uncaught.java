// ADR-023：スレッドの中の捕まえない例外は、標準エラーに 1 行を書き、そのスレッドだけが終わる（main は続く）
public class Main {
    static int[] data = new int[2];

    static void work(int i) {
        data[i] = 10 / (1 - i);
    }

    public static void main(String[] args) throws InterruptedException {
        Thread ok = new Thread(() -> work(0));
        Thread bad = new Thread(() -> work(1));
        ok.start();
        ok.join();
        bad.start();
        bad.join();
        System.out.println("main goes on " + data[0] + " " + bad.isAlive());
        Thread boom = new Thread(() -> { throw new IllegalStateException("boom"); }, "boomer");
        boom.start();
        boom.join();
        System.out.println("end");
    }
}
