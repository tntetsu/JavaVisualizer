import java.util.*;
import java.util.function.*;

public class Main {
    static class V<T> { T x; V(T x) { this.x = x; } T get() { return x; } }

    public static void main(String[] args) {
        List<Integer> src = List.of(1, 2);
        Map<String, Integer> sm = Map.of("a", 1);
        // 写す元の要素の型が、作る物の要素の型に入る
        List<Number> x = new ArrayList<>(src);
        List<Object> y = new LinkedList<>(src);
        Deque<Number> d = new ArrayDeque<>(src);
        Map<String, Number> m = new HashMap<>(sm);
        Map<Object, Object> t = new TreeMap<>(sm);
        List<String> e = new ArrayList<>(10);
        List<Integer> s = new ArrayList<>(Set.of(3));
        List<? extends Number> ro = src;
        List<Number> fromWild = new ArrayList<>(ro);
        Set<Integer> hs = new HashSet<Integer>(src);
        PriorityQueue<Integer> pq = new PriorityQueue<>(src);
        Map<String, ? extends Number> mixed = new TreeMap<>(Map.of("p", 1, "q", 2.5));
        System.out.println(x + " " + y + " " + d + " " + m + " " + t + " " + e + " " + s + " " + fromWild + " " + hs + " " + pq.peek() + " " + mixed);

        // 型引数の数が合っている組み込みの総称の型
        Map.Entry<String, Integer> en = Map.entry("k", 1);
        AbstractMap.SimpleEntry<String, List<Integer>> se = new AbstractMap.SimpleEntry<>("l", src);
        Function<Integer, String> f = n -> "n" + n;
        BiFunction<Integer, Integer, Integer> add = (a, b) -> a + b;
        Optional<String> op = Optional.of("o");
        Iterator<Integer> it = src.iterator();
        Comparator<String> cmp = (p, q) -> p.compareTo(q);
        System.out.println(en + " " + se + " " + f.apply(1) + " " + add.apply(2, 3) + " " + op.get() + " " + it.next() + " " + cmp.compare("a", "b"));

        // キャプチャの値の switch は、default だけなら書ける。int の変数に入れれば case も書ける
        V<? extends Integer> v = new V<Integer>(3);
        switch (v.get()) { default: System.out.println("any"); }
        int k = v.get();
        switch (k) { case 3: System.out.println("three"); break; default: System.out.println("other"); }

        // 総称の static メソッドの結果を、親の型・同じ型に入れる
        Collection<String> c = List.of("a");
        Iterable<String> ib = Set.of("b");
        Object o = Map.entry("c", 1);
        Map.Entry<String, Integer> me = Map.entry("d", 2);
        System.out.println(c + " " + ib + " " + o + " " + me);
    }
}
