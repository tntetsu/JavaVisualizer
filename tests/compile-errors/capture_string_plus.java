public class Main {
    static class V<T> { T x; V(T x) { this.x = x; } T get() { return x; } }
    public static void main(String[] args) {
        V<? extends Integer> v = new V<Integer>(3);
        V<? extends String> t = new V<String>("x");
        V<? extends Number> w = new V<Double>(2.5);
        System.out.println(t.get() + 1);
    }
}
