public class Main {
    record R(int x) {
        @Override
        public int y() { return x; }
    }
    public static void main(String[] args) {
        System.out.println("ok");
    }
}
