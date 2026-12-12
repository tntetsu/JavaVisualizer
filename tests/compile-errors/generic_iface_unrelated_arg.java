public class Main {
    interface Box<T> {
        T get();
    }

    static class Other {
        int v = 1;
    }

    static <T> T first(Box<T> b) {
        return b.get();
    }

    public static void main(String[] args) {
        System.out.println(first(new Other()));
    }
}
