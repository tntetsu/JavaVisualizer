// ADR-023：同じスレッドを 2 回 start() すると IllegalThreadStateException
public class Main {
    public static void main(String[] args) throws InterruptedException {
        Thread t = new Thread(() -> System.out.println("run"));
        t.start();
        t.join();
        t.start();
    }
}
