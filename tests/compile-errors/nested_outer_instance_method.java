public class Main {
    int size = 3;
    int twice(int n) {
        return n * 2;
    }

    static class Counter {
        int next() {
            return twice(1);
        }
    }

    public static void main(String[] args) {
        System.out.println(new Counter().next());
    }
}
