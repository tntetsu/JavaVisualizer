public class Main {
    static <T> T bigger(T a, T b) {
        if (a > b) return a;
        return b;
    }
    public static void main(String[] args) {
        System.out.println(bigger(3, 5));
    }
}
