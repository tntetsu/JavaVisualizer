import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;

// 匿名クラス（ADR-028）：Comparator・java.util.function・Iterator・スレッドなど、ライブラリの型から作るもの
public class Main {
    static <T> List<T> keep(List<T> xs, Predicate<T> p) {
        List<T> r = new ArrayList<>();
        for (T x : xs) if (p.test(x)) r.add(x);
        return r;
    }
    static <T extends Comparable<T>> Comparator<T> rev() {
        return new Comparator<T>() { public int compare(T a, T b) { return b.compareTo(a); } };
    }
    static <T> Iterator<T> once(T v) {
        return new Iterator<T>() {
            T val = v;
            boolean done;
            public boolean hasNext() { return !done; }
            public T next() { done = true; return val; }
        };
    }
    static Iterable<Integer> range(int lo, int hi) {
        return new Iterable<>() {
            public Iterator<Integer> iterator() {
                return new Iterator<Integer>() {
                    int cur = lo;
                    @Override public boolean hasNext() { return cur < hi; }
                    @Override public Integer next() {
                        if (!hasNext()) throw new NoSuchElementException("end");
                        return cur++;
                    }
                };
            }
        };
    }
    static final Comparator<String> BY_LEN = new Comparator<>() {
        public int compare(String a, String b) { return Integer.compare(a.length(), b.length()); }
    };
    static int[] call(Function<int[], int[]> f, int... xs) { return f.apply(xs); }

    public static void main(String[] args) throws Exception {
        int sum = 0;
        for (int x : range(2, 6)) sum += x;
        System.out.println(sum);
        Iterator<Integer> it = range(0, 1).iterator();
        it.next();
        try { it.next(); } catch (NoSuchElementException e) { System.out.println(e.getMessage()); }
        Iterator<String> one = once("v");
        while (one.hasNext()) System.out.println(one.next());

        List<String> w = new ArrayList<>(List.of("ccc", "a", "bb", "dd"));
        w.sort(BY_LEN);
        System.out.println(w);
        Collections.sort(w, new Comparator<String>() { public int compare(String a, String b) { return b.compareTo(a); } });
        System.out.println(w);
        w.sort(BY_LEN.reversed().thenComparing(Main.<String>rev()));
        System.out.println(w + " " + Collections.max(w, BY_LEN));
        TreeMap<String, Integer> tm = new TreeMap<>(new Comparator<String>() { public int compare(String a, String b) { return b.compareTo(a); } });
        for (String x : w) tm.put(x, x.length());
        System.out.println(tm);
        PriorityQueue<int[]> pq = new PriorityQueue<>(new Comparator<int[]>() { public int compare(int[] a, int[] b) { return a[1] - b[1]; } });
        pq.add(new int[] {1, 9});
        pq.add(new int[] {2, 3});
        System.out.println(pq.poll()[0]);
        TreeSet<String> ts = new TreeSet<>(BY_LEN);
        ts.addAll(w);
        System.out.println(ts);

        int min = 2;
        String suffix = "!";
        System.out.println(keep(w, new Predicate<String>() { public boolean test(String x) { return x.length() > min; } })
            + " " + keep(w, new Predicate<>() { public boolean test(String x) { return x.length() < min; } }));
        System.out.println(w.stream().map(new Function<String, String>() { public String apply(String x) { return x + suffix; } })
            .filter(new Predicate<String>() { public boolean test(String x) { return x.length() > min; } })
            .reduce("", new BinaryOperator<String>() { public String apply(String a, String b) { return a + b; } }));
        w.forEach(new Consumer<String>() { int n = 0; public void accept(String x) { System.out.print(n++ + x + " "); } });
        System.out.println();
        w.replaceAll(new UnaryOperator<String>() { public String apply(String x) { return x.toUpperCase(); } });
        w.removeIf(new Predicate<String>() { public boolean test(String x) { return x.startsWith("A"); } });
        Map<String, List<Integer>> g = new TreeMap<>();
        for (String x : w) {
            g.computeIfAbsent(x.substring(0, 1), new Function<String, List<Integer>>() {
                public List<Integer> apply(String k) { return new ArrayList<>(); }
            }).add(x.length());
        }
        System.out.println(w + " " + g);
        BiFunction<Integer, Integer, Integer> add = new BiFunction<>() { public Integer apply(Integer x, Integer y) { return x + y; } };
        IntBinaryOperator mul = new IntBinaryOperator() { public int applyAsInt(int x, int y) { return x * y; } };
        System.out.println(add.apply(2, 3) + mul.applyAsInt(4, 5));
        System.out.println(call(new Function<int[], int[]>() { public int[] apply(int[] xs) { xs[0]++; return xs; } }, 1, 2)[0]);
        Comparable<Integer> cp = new Comparable<>() { public int compareTo(Integer x) { return 7 - x; } };
        System.out.println(cp.compareTo(3));

        try (AutoCloseable ac = new AutoCloseable() { public void close() { System.out.println("closed" + suffix); } }) {
            System.out.println("body");
        }
        try {
            throw new Exception("boom") { public String getMessage() { return "M:" + super.getMessage() + min; } };
        } catch (Exception e) {
            System.out.println(e.getMessage() + " " + e);
        }

        Thread t = new Thread() { int k = 5; public void run() { System.out.println("in " + k + suffix + getName()); } };
        t.setName("w1");
        t.start();
        t.join();
        Thread t2 = new Thread(new Runnable() { public void run() { System.out.println(Thread.currentThread().getName() + min); } }, "w2");
        t2.start();
        t2.join();
        ExecutorService ex = Executors.newFixedThreadPool(1);
        Future<Integer> fu = ex.submit(new Callable<Integer>() { public Integer call() throws Exception { return min * 50; } });
        System.out.println(fu.get());
        ex.shutdown();
    }
}
