public class Main {
    interface Transformer<A, B> {
        B apply(A a);
    }

    public static void main(String[] args) {
        Transformer<String, Integer> len = s -> s.length();
        System.out.println(len.apply(3));
    }
}
