import java.util.*;

public class Main {
    public static void main(String[] args) {
        int[][] grid = {{1, 2}, {3, 4}};
        System.out.println(Arrays.deepToString(grid));
        int[][][] cube = {{{1}, {2, 3}}, {{}}};
        System.out.println(Arrays.deepToString(cube));
        Object[] mixed = {1, new int[]{2, 3}, new String[]{"x"}, null, "s", new double[]{1.5}};
        System.out.println(Arrays.deepToString(mixed));
        String[][] names = {{"a", null}, null};
        System.out.println(Arrays.deepToString(names));
        String[] none = null;
        System.out.println(Arrays.deepToString(none));
        char[][] cs = {{'a', 'b'}};
        System.out.println(Arrays.deepToString(cs));
    }
}
