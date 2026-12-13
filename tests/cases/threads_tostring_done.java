public class Main {
    public static void main(String[] args) throws InterruptedException {
        Thread t = new Thread(() -> System.out.println("run"), "worker");
        System.out.println(t.toString().substring(t.toString().indexOf(',')));
        t.start();
        t.join();
        System.out.println(t.toString().substring(t.toString().indexOf(',')));
        Thread me = Thread.currentThread();
        System.out.println(me.toString().substring(me.toString().indexOf(',')));
    }
}
