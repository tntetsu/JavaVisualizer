public class Main {
    interface Transformer<A, B> {
        B apply(A a);
    }

    static class Len implements Transformer<String, Integer> {
    }

    public static void main(String[] args) {
    }
}
