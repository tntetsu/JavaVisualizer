public class Main {
    static class V<T> { T x; V(T x) { this.x = x; } T get() { return x; } }
    public static void main(String[] args) {
        V<? extends Integer> v = new V<Integer>(3);
        int r = switch (v.get()) { case 3 -> 1; default -> 0; };
    }
}
