import java.util.Arrays;

public class Main {
    static void trySort(int[] a, int from, int to) {
        try {
            Arrays.sort(a, from, to);
            System.out.println(Arrays.toString(a));
        } catch (RuntimeException e) {
            System.out.println(e);
        }
    }

    static void tryFill(int[] a, int from, int to) {
        try {
            Arrays.fill(a, from, to, 9);
            System.out.println(Arrays.toString(a));
        } catch (RuntimeException e) {
            System.out.println(e);
        }
    }

    public static void main(String[] args) {
        int[] a = {5, 3, 8, 1, 9, 2};
        Arrays.sort(a, 1, 4);
        System.out.println(Arrays.toString(a));
        String[] words = {"pear", "fig", "apple", "kiwi"};
        Arrays.sort(words, 0, 3, (x, y) -> x.length() - y.length());
        System.out.println(Arrays.toString(words));
        int[] b = {0, 0, 0, 0};
        Arrays.fill(b, 1, 3, 7);
        System.out.println(Arrays.toString(b));
        trySort(new int[] {3, 2, 1}, 2, 1);
        trySort(new int[] {3, 2, 1}, -1, 2);
        trySort(new int[] {3, 2, 1}, 0, 4);
        trySort(new int[] {3, 2, 1}, 1, 1);
        tryFill(new int[] {1, 2}, 2, 1);
        tryFill(new int[] {1, 2}, 0, 3);
        tryFill(new int[] {1, 2}, -2, 1);
    }
}
