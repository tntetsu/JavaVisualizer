// ADR-023：extends Thread（自分の run・getName を修飾なしで）、名前の番号、setName、currentThread、run() を直接呼ぶ、Object の equals
public class Main {
    static class Worker extends Thread {
        private final int n;
        Worker(int n) { this.n = n; }
        Worker(String name, int n) { super(name); this.n = n; }
        @Override
        public void run() {
            System.out.println(getName() + " runs " + n + " on " + Thread.currentThread().getName());
        }
    }

    public static void main(String[] args) throws InterruptedException {
        System.out.println(Thread.currentThread().getName());
        Worker w1 = new Worker(1);
        Worker w2 = new Worker("named", 2);
        Thread plain = new Thread(() -> System.out.println("plain on " + Thread.currentThread().getName()));
        w1.setName("first");
        System.out.println(w1.getName() + " " + w2.getName() + " " + plain.getName() + " " + w1.isAlive());
        w1.run();   // start() でなく run()：main のまま動く
        w1.start();
        w1.join();
        w2.start();
        w2.join();
        plain.start();
        plain.join();
        System.out.println("alive " + w1.isAlive() + " " + w2.isAlive());
        Thread none = new Thread();
        none.start();
        none.join();
        System.out.println(none.getName());
        System.out.println(none.equals(none) + " " + none.equals(plain));   // 表にないメソッドは Object のもの
    }
}
