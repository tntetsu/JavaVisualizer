// ADR-023 追記（ライブラリ）例 6：main が捕まえられなかった例外で終わっても、本物はほかのスレッドが終わるまで動かしてから終える
// （ほかのスレッドは main より十分長く眠るので、本物でも main の例外の後に動く）
public class Main {
    static int count = 0;

    public static void main(String[] args) {
        Thread t = new Thread(() -> {
            try {
                Thread.sleep(300);
            } catch (InterruptedException e) {
            }
            count = 1;
            System.out.println("worker done " + count);
        });
        t.start();
        System.out.println("main start");
        int[] a = new int[2];
        a[2] = 5;
        System.out.println("never");
    }
}
