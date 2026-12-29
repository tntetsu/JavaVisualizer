import java.util.*;

public class Main {
    static int calls = 0;
    static void add(int x) { calls += x; }

    static Map<String, Integer> prices(int rate) {
        return new HashMap<>() {{
            put("apple", 100 * rate);
            put("pen", 50);
            int n = size();
            put("count", n);
        }};
    }

    static final List<String> NAMES = new ArrayList<>() {{
        add("b");
        add("a");
        Collections.sort(this);
    }};

    int base = 7;
    List<Integer> own() {
        return new ArrayList<Integer>(List.of(1, 2)) {{
            add(base);
            for (int i = 0; i < 2; i++) {
                add(i * 10);
            }
            this.remove(0);
        }};
    }

    static <T> Set<T> both(T a, T b) {
        return new LinkedHashSet<>() {{ add(a); add(b); add(a); }};
    }

    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>() {{ add(1); add(2); }};
        System.out.println(xs + " " + xs.size() + " " + calls);
        System.out.println(prices(2));
        System.out.println(NAMES);
        System.out.println(new Main().own());
        System.out.println(both("x", "y"));
        Deque<Integer> q = new ArrayDeque<>() {{ push(1); push(2); }};
        q.addLast(3);
        System.out.println(q);
        Map<String, List<Integer>> g = new TreeMap<>() {{
            put("k", new ArrayList<>() {{ add(5); }});
            forEach((k, v) -> System.out.println(k + v));
        }};
        System.out.println(g + " " + g.equals(Map.of("k", List.of(5))));
        System.out.println(xs.equals(List.of(1, 2)) + " " + xs.getClass().getName() + " [" + xs.getClass().getSimpleName() + "] " + (xs.getClass() == ArrayList.class));
        PriorityQueue<Integer> pq = new PriorityQueue<>((a, b) -> b - a) {{ add(3); add(9); }};
        System.out.println(pq.poll());
        try {
            List<Integer> bad = new ArrayList<>() {{ add(1); get(5); }};
        } catch (IndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
    }
}
