// ADR-023 段階 2：Runnable のラムダ式の本体は、外側のメソッドの throws に関係なく、検査例外を投げられない（run() は何も投げない）
public class Main {
    public static void main(String[] args) throws InterruptedException {
        Thread t = new Thread(() -> Thread.sleep(10));
        t.start();
        t.join();
    }
}
