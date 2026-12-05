public class Main {
    static class Box<T> {
        T value;
        void set(T v) { value = v; }
    }
    public static void main(String[] args) {
        Box<String> b = new Box<>();
        b.set(3);
    }
}
