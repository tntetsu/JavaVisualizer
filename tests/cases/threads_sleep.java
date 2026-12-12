// ADR-023：Thread.sleep は仮の時計で眠る。短く眠ったスレッドが先に起きる。join(ミリ秒) は長くてもその時間まで待つ
public class Main {
    static void nap(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            System.out.println("interrupted");
        }
    }

    public static void main(String[] args) throws InterruptedException {
        Thread slow = new Thread(() -> { nap(600); System.out.println("slow"); });
        Thread fast = new Thread(() -> { nap(20); System.out.println("fast"); });
        slow.start();
        fast.start();
        fast.join();
        System.out.println("fast joined, slow alive " + slow.isAlive());
        slow.join(30);
        System.out.println("after join(30) slow alive " + slow.isAlive());
        slow.join();
        System.out.println("slow alive " + slow.isAlive());
        Thread.sleep(0);
        Thread late = new Thread(() -> System.out.println("late"));
        late.start();   // main が終わっても、ほかのスレッドが終わるまで動く
        System.out.println("main ends");
    }
}
