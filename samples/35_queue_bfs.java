import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Deque;
import java.util.Queue;

public class Main {
    public static void main(String[] args) {
        // 幅優先探索：スタート (0, 0) から各マスまでの最短の歩数（# は壁）
        String[] grid = {
            "..#",
            ".#.",
            "...",
        };
        int[][] dist = new int[3][3];
        for (int[] row : dist) {
            Arrays.fill(row, -1);
        }
        Queue<int[]> queue = new ArrayDeque<>();
        queue.add(new int[]{0, 0});
        dist[0][0] = 0;
        int[][] moves = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
        while (!queue.isEmpty()) {
            int[] p = queue.poll();
            for (int[] m : moves) {
                int y = p[0] + m[0];
                int x = p[1] + m[1];
                if (y < 0 || y >= 3 || x < 0 || x >= 3) continue;
                if (grid[y].charAt(x) == '#' || dist[y][x] >= 0) continue;
                dist[y][x] = dist[p[0]][p[1]] + 1;
                queue.add(new int[]{y, x});
            }
        }
        for (int[] row : dist) {
            System.out.println(Arrays.toString(row));
        }

        // スタック：かっこの対応
        String s = "([]())";
        Deque<Character> stack = new ArrayDeque<>();
        boolean ok = true;
        for (char c : s.toCharArray()) {
            if (c == '(' || c == '[') {
                stack.push(c);
            } else if (stack.isEmpty() || stack.pop() != (c == ')' ? '(' : '[')) {
                ok = false;
            }
        }
        System.out.println(s + " " + (ok && stack.isEmpty()));
    }
}
