// 境界が組み込みの型の型パラメータ（T extends List<Integer>）の値のメソッド（ADR-033）
import java.util.*;
public class Main {
    static <T extends List<Integer>> int total(T xs) {
        int sum = 0;
        for (int i = 0; i < xs.size(); i++) {
            sum += xs.get(i);
        }
        for (int x : xs) {
            sum += x;
        }
        xs.add(9);
        return sum;
    }
    static <E, T extends Collection<E>> E first(T c) {
        for (E e : c) {
            return e;
        }
        return c.iterator().next();
    }
    static <K, M extends Map<K, Integer>> void count(M m, K key) {
        m.put(key, m.getOrDefault(key, 0) + 1);
        m.merge(key, 1, Integer::sum);
    }
    static <S extends String> int slen(S s) { return s.length() + s.indexOf("b"); }
    static <N extends Number> double half(N n) { return n.doubleValue() / 2; }
    static class Bag<E, L extends List<E>> {
        L items;
        Bag(L items) { this.items = items; }
        void put(E e) { items.add(e); }
        E last() { return items.get(items.size() - 1); }
        boolean has(E e) { return items.contains(e); }
    }
    static <T extends Set<String>> boolean addAll(T set, String... xs) {
        boolean changed = false;
        for (String x : xs) {
            changed |= set.add(x.toUpperCase());
        }
        set.forEach(x -> System.out.print(x + ";"));
        System.out.println(set.stream().map(x -> x.length()).toList());
        return changed;
    }
    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3));
        System.out.println(total(xs) + " " + xs);
        System.out.println(first(xs) + " " + first(new TreeSet<>(List.of("q", "p"))));
        Map<String, Integer> m = new HashMap<>();
        count(m, "a");
        count(m, "a");
        System.out.println(m);
        System.out.println(slen("abc") + " " + half(5));
        Bag<String, List<String>> b = new Bag<>(new ArrayList<>());
        b.put("x");
        b.put("y");
        System.out.println(b.last() + " " + b.has("x") + " " + b.items);
        System.out.println(addAll(new TreeSet<>(), "a", "bb"));
    }
}
