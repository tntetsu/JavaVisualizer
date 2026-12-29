public class Main {
    static class P {
        int x;
        @Override
        public boolean equals(P o) { return x == o.x; }
    }
    public static void main(String[] args) {
        System.out.println("ok");
    }
}
