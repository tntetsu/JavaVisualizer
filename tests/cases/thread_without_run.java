public class Main {
    static class W extends Thread { int n = 1; W() { setName("w1"); System.out.println(getName()); } }
    public static void main(String[] args) throws Exception {
        W w = new W();
        w.start();
        w.join();
        System.out.println(w.isAlive());
        w.run();
        Thread t = new Thread(() -> System.out.println("run")) {{ setName("w"); }};
        System.out.println(t.getName());
        t.start();
        t.join();
    }
}
