public class Main {
    interface Box<T> {
        T get();
    }

    static class IntBox implements Box<Integer> {
        public String get() {
            return "x";
        }
    }

    public static void main(String[] args) {
    }
}
