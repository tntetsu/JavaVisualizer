import java.util.*;

public class Main {
    static class RangeIterator implements Iterator<Integer> {
        int i = 0;
        final int n;
        RangeIterator(int n) { this.n = n; }
        public boolean hasNext() { return i < n; }
        public Integer next() { return i++; }
    }

    static class Range implements Iterable<Integer> {
        final int n;
        Range(int n) { this.n = n; }
        public Iterator<Integer> iterator() { return new RangeIterator(n); }
    }

    static int find(int[][] grid, int target) {
        int found = -1;
        search:
        for (int r = 0; r < grid.length; r++) {
            for (int c = 0; c < grid[r].length; c++) {
                if (grid[r][c] == target) {
                    found = r * 10 + c;
                    break search;
                }
            }
        }
        return found;
    }

    static int firstRepeat(List<String> words) {
        outer:
        while (true) {
            for (int i = 0; i < words.size(); i++) {
                for (int j = i + 1; j < words.size(); j++) {
                    if (words.get(i).equals(words.get(j))) {
                        return i;
                    }
                }
            }
            break outer;
        }
        return -1;
    }

    public static void main(String[] args) {
        int[][] grid = { {1, 2, 3}, {4, 5, 6}, {7, 8, 9} };
        System.out.println(find(grid, 5) + " " + find(grid, 10));

        // continue ラベル：外側のループの次の回へ（for の更新は実行する）
        int pairs = 0;
        rows:
        for (int i = 0; i < 4; i++) {
            for (int j = 0; j < 4; j++) {
                if (j > i) continue rows;
                pairs++;
            }
        }
        System.out.println("pairs " + pairs);

        // 拡張 for・while・do のラベル
        StringBuilder sb = new StringBuilder();
        each:
        for (int x : new int[] {3, 1, 4, 1, 5, 9}) {
            int k = 0;
            while (k < x) {
                k++;
                if (k == 4) continue each;
                if (x == 9) break each;
            }
            sb.append(x);
        }
        System.out.println(sb);
        int n = 0;
        loop:
        do {
            n++;
            for (String s : List.of("a", "b", "c")) {
                if (n % 2 == 0 && s.equals("b")) continue loop;
                if (n > 4) break loop;
            }
        } while (n < 10);
        System.out.println("n " + n);

        // 自作の Iterable の拡張 for
        int sum = 0;
        it:
        for (int v : new Range(10)) {
            for (int w : new Range(3)) {
                if (v + w > 6) break it;
                sum += w;
            }
        }
        System.out.println("sum " + sum);

        // switch の中から外のループを抜ける・次の回へ
        String log = "";
        scan:
        for (char ch : "ab#cd!ef".toCharArray()) {
            switch (ch) {
                case '#':
                    continue scan;
                case '!':
                    break scan;
                default:
                    log += ch;
                    break;
            }
            log += ".";
        }
        System.out.println(log);

        // ループでない文のラベル（ブロック・if）と、入れ子のラベル
        int x;
        block:
        {
            x = 1;
            if (grid[0][0] == 1) break block;
            x = 2;
        }
        check:
        if (x == 1) {
            System.out.println("in if");
            if (x > 0) break check;
            System.out.println("not printed");
        }
        a: b: for (int i = 0; i < 3; i++) {
            if (i == 1) continue b;
            if (i == 2) break b;
            System.out.println("i " + i);
        }
        System.out.println("x " + x);

        // try の finally を通って抜ける
        out:
        for (int i = 0; i < 3; i++) {
            try {
                if (i == 1) break out;
                System.out.println("try " + i);
            } finally {
                System.out.println("finally " + i);
            }
        }
        System.out.println(firstRepeat(List.of("p", "q", "p")) + " " + firstRepeat(List.of("p", "q")));
    }
}
