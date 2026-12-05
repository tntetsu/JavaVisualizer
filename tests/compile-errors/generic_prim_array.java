public class Main {
    static <T> void show(T[] items) {
        System.out.println(items.length);
    }
    public static void main(String[] args) {
        int[] xs = {1, 2};
        show(xs);
    }
}
