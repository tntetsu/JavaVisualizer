public class Main {
    static class V<T extends Number> { }
    static void g(V<? super String> v) { }
    public static void main(String[] args) {
    }
}
