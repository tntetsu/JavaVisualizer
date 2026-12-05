public class Main {
    static <T> int size(T x) {
        return x.length();
    }
    public static void main(String[] args) {
        System.out.println(size("abc"));
    }
}
