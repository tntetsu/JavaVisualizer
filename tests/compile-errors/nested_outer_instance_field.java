public class Main {
    int size = 3;
    int twice(int n) {
        return n * 2;
    }

    static class Counter {
        int next() {
            return size;
        }
    }

    public static void main(String[] args) {
        System.out.println(new Counter().next());
    }
}
