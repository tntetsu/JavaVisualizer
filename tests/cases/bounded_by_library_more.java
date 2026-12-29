// 境界が組み込みの型の型パラメータ：並べ替え・ストリーム・自作の Iterable・ラムダ式など（ADR-033）
import java.util.*;
import java.util.function.*;
import java.util.stream.*;
public class Main {
    static class Bag implements Iterable<String> {
        List<String> xs = new ArrayList<>(List.of("p", "q"));
        public Iterator<String> iterator() { return xs.iterator(); }
    }
    static <T extends List<Integer>> void sorted(T xs) {
        Collections.sort(xs);
        System.out.println(xs + " " + Collections.max(xs) + " " + (new ArrayList<>(xs).get(0) + 1));
    }
    static <T extends List<? extends Number>> double sum(T xs) {
        double s = 0;
        for (Number n : xs) {
            s += n.doubleValue();
        }
        return s + xs.get(0).intValue();
    }
    static <E, T extends Iterable<E>> E head(T xs) { return xs.iterator().next(); }
    static <T extends Iterable<String>> int chars(T xs) {
        int n = 0;
        for (String s : xs) {
            n += s.length();
        }
        return n;
    }
    static <T extends Deque<Integer>> int stack(T q) {
        q.push(1);
        q.push(2);
        return q.pop() + q.peek();
    }
    static <T extends StringBuilder> T twice(T b) {
        b.append("x").append(1);
        return b;
    }
    static <T extends Runnable> void run(T r) { r.run(); }
    static <T, F extends Function<T, Integer>> int apply(T x, F g) { return g.apply(x) + 1; }
    static <T extends Map<String, List<Integer>>> int group(T m) {
        m.computeIfAbsent("a", k -> new ArrayList<>()).add(4);
        int n = 0;
        for (Map.Entry<String, List<Integer>> e : m.entrySet()) {
            n += e.getValue().size();
        }
        return n;
    }
    static <A extends List<String>, B extends A> int two(B b) { return b.size() + b.get(0).length(); }
    static <T extends Integer> int calc(T n) {
        int k = -n;
        k += n;
        return k + n * 2 + (n > 1 ? 1 : 0) + n.compareTo(2);
    }
    static <T extends List<Integer>> List<Integer> doubled(T xs) {
        var s = xs.stream().map(x -> x * 2).collect(Collectors.toList());
        xs.removeIf(x -> x > 1);
        xs.sort(Comparator.reverseOrder());
        System.out.println(xs);
        return s;
    }
    public static void main(String[] args) {
        sorted(new ArrayList<>(List.of(3, 1)));
        System.out.println(sum(List.of(3, 1)));
        String s = head(new Bag());
        System.out.println(s + chars(new Bag()) + chars(List.of("ab")));
        System.out.println(stack(new ArrayDeque<>()));
        System.out.println(twice(new StringBuilder("a")).length());
        run(() -> System.out.println("run"));
        Function<String, Integer> h = String::length;
        System.out.println(apply("abc", h));
        System.out.println(group(new TreeMap<>()));
        System.out.println(two(List.of("abc")) + " " + calc(3));
        System.out.println(doubled(new ArrayList<>(List.of(1, 0, 3))));
    }
}
