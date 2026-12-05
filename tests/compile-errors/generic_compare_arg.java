public class Main {
    static <T extends Comparable<T>> boolean less(T a, String b) {
        return a.compareTo(b) < 0;
    }
    public static void main(String[] args) {
    }
}
