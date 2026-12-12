import java.util.*;

// 幅優先探索・かっこの対応・ダイクストラ法（ADR-019）
public class Main {
    static int bfs(String[] grid) {
        int h = grid.length, w = grid[0].length();
        int[][] dist = new int[h][w];
        for (int[] row : dist) Arrays.fill(row, -1);
        Queue<int[]> q = new ArrayDeque<>();
        q.add(new int[]{0, 0});
        dist[0][0] = 0;
        int[] dy = {1, -1, 0, 0}, dx = {0, 0, 1, -1};
        while (!q.isEmpty()) {
            int[] p = q.poll();
            for (int k = 0; k < 4; k++) {
                int y = p[0] + dy[k], x = p[1] + dx[k];
                if (y < 0 || y >= h || x < 0 || x >= w || grid[y].charAt(x) == '#' || dist[y][x] >= 0) continue;
                dist[y][x] = dist[p[0]][p[1]] + 1;
                q.add(new int[]{y, x});
            }
        }
        return dist[h - 1][w - 1];
    }

    static boolean balanced(String s) {
        Deque<Character> st = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            if (c == '(' || c == '[') st.push(c);
            else {
                if (st.isEmpty()) return false;
                char open = st.pop();
                if ((c == ')' && open != '(') || (c == ']' && open != '[')) return false;
            }
        }
        return st.isEmpty();
    }

    static int evalRpn(String expr) {
        Stack<Integer> st = new Stack<>();
        for (String t : expr.split(" ")) {
            switch (t) {
                case "+" -> st.push(st.pop() + st.pop());
                case "*" -> st.push(st.pop() * st.pop());
                case "-" -> { int b = st.pop(), a = st.pop(); st.push(a - b); }
                default -> st.push(Integer.parseInt(t));
            }
        }
        return st.pop();
    }

    static int[] dijkstra(int n, int[][] edges, int src) {
        List<List<int[]>> g = new ArrayList<>();
        for (int i = 0; i < n; i++) g.add(new ArrayList<>());
        for (int[] e : edges) {
            g.get(e[0]).add(new int[]{e[1], e[2]});
            g.get(e[1]).add(new int[]{e[0], e[2]});
        }
        int[] dist = new int[n];
        Arrays.fill(dist, Integer.MAX_VALUE);
        dist[src] = 0;
        PriorityQueue<int[]> pq = new PriorityQueue<>((a, b) -> Integer.compare(a[0], b[0]));
        pq.offer(new int[]{0, src});
        while (!pq.isEmpty()) {
            int[] cur = pq.poll();
            int d = cur[0], u = cur[1];
            if (d > dist[u]) continue;
            for (int[] e : g.get(u)) {
                if (d + e[1] < dist[e[0]]) {
                    dist[e[0]] = d + e[1];
                    pq.offer(new int[]{dist[e[0]], e[0]});
                }
            }
        }
        return dist;
    }


    static class Job implements Comparable<Job> {
        String name;
        int prio;
        Job(String name, int prio) { this.name = name; this.prio = prio; }
        public int compareTo(Job o) { return prio - o.prio; }
        public String toString() { return name + ":" + prio; }
    }

    public static void main(String[] args) {
        System.out.println(bfs(new String[]{"..#.", "...#", "#...", "..#."}));
        System.out.println(balanced("([()])") + " " + balanced("([)]") + " " + balanced("(("));
        System.out.println(evalRpn("3 4 + 2 * 7 -"));
        System.out.println(Arrays.toString(dijkstra(5, new int[][]{{0, 1, 4}, {0, 2, 1}, {2, 1, 2}, {1, 3, 1}, {2, 3, 5}, {3, 4, 3}}, 0)));
        PriorityQueue<Job> jobs = new PriorityQueue<>();
        jobs.add(new Job("c", 3));
        jobs.add(new Job("a", 1));
        jobs.add(new Job("b", 2));
        System.out.println(jobs);
        while (!jobs.isEmpty()) System.out.print(jobs.poll() + " ");
        System.out.println();
        PriorityQueue<Job> byName = new PriorityQueue<>(Comparator.comparing((Job j) -> j.name).reversed());
        byName.add(new Job("x", 1));
        byName.add(new Job("z", 2));
        byName.add(new Job("y", 3));
        System.out.println(byName.peek());
        // 幅優先探索の順に木をたどる（キューにリストを入れる）
        Queue<List<Integer>> paths = new LinkedList<>();
        paths.add(new ArrayList<>(List.of(1)));
        List<List<Integer>> out = new ArrayList<>();
        while (!paths.isEmpty() && out.size() < 5) {
            List<Integer> p = paths.remove();
            out.add(p);
            for (int c = 0; c < 2; c++) {
                List<Integer> np = new ArrayList<>(p);
                np.add(p.get(p.size() - 1) * 2 + c);
                paths.add(np);
            }
        }
        System.out.println(out + " " + paths.size());
    }
}
