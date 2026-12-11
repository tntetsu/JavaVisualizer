public class Main {
    static int count = 5;
    static int twice(int n) {
        return n * 2;
    }

    static class Counter {
        int next() {
            count++;
            return twice(count);
        }
    }

    public static void main(String[] args) {
        Counter c = new Counter();
        System.out.println(c.next());
        System.out.println(count);
    }
}
