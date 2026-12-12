// ADR-023：start() では切り替えず、main が join で止まったら、待っていたスレッドが順に動く（本物は行の順が変わりうるので並べ替えて比べる）
public class Main {
    public static void main(String[] args) throws InterruptedException {
        Thread a = new Thread(() -> System.out.println("A"));
        Thread b = new Thread(() -> System.out.println("B"), "bee");
        a.start();
        b.start();
        System.out.println("main waits");
        a.join();
        b.join();
        System.out.println(a.getName() + " " + b.getName() + " " + a.isAlive());
    }
}
