public class Main {
    public static void main(String[] args) {
        Object o = new Object() {
            int twice(int x) { return x * 2; }
        };
        System.out.println(o.twice(3));
    }
}
