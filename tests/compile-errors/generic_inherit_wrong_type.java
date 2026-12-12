public class Main {
    static class Box<T> {
        T x;

        Box(T x) {
            this.x = x;
        }

        T get() {
            return x;
        }
    }

    static class IntBox extends Box<Integer> {
        IntBox(int v) {
            super(v);
        }
    }

    public static void main(String[] args) {
        IntBox b = new IntBox(1);
        String s = b.get();
    }
}
