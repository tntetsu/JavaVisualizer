public class Main {
    static class V<T> { T x; V(T x) { this.x = x; } T get() { return x; } }
    public static void main(String[] args) {
        V<? extends String> s = new V<String>("x");
        switch (s.get()) { case "x": System.out.println(1); break; default: break; }
    }
}
