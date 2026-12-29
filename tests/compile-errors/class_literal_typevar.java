public class Main {
    static <T> void f(T x) {
        System.out.println(T.class);
    }
    public static void main(String[] args) { f(1); }
}
