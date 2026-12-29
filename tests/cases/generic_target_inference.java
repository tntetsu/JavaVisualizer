// 総称メソッドの型引数を、代入先の型から決める（ADR-032）
import java.util.*;
import java.util.function.*;
public class Main {
    static <T extends Comparable<T>> Comparator<T> rev() { return (a, b) -> b.compareTo(a); }
    static <T> List<T> empty() { return new ArrayList<>(); }
    static <T> List<T> listOf(int n, Supplier<T> s) {
        List<T> out = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            out.add(s.get());
        }
        return out;
    }
    static <K, V extends Comparable<V>> Comparator<Map.Entry<K, V>> byValue() {
        return (a, b) -> a.getValue().compareTo(b.getValue());
    }
    static <T> T nothing() { return null; }
    static <T> T pick(T a, T b) { return b; }
    static <T extends Comparable<T>> void sort(List<T> xs, Comparator<T> c) { xs.sort(c); }
    static class Box<T> {
        T v;
        Box(T v) { this.v = v; }
        static <T> Box<T> of(T v) { return new Box<>(v); }
        static <T> Box<T> none() { return new Box<>(null); }
        <R> Box<R> map(Function<T, R> f) { return new Box<>(f.apply(v)); }
    }
    static Comparator<Integer> desc() { return rev(); }
    static int size(List<String> xs) { return xs.size(); }
    public static void main(String[] args) {
        Comparator<String> c = rev();
        List<String> xs = new ArrayList<>(List.of("a", "c", "b"));
        xs.sort(c);
        System.out.println(xs);
        xs.sort(rev());
        System.out.println(xs);
        List<Integer> ys = empty();
        ys.add(3);
        ys.add(5);
        ys.sort(desc());
        System.out.println(ys);
        System.out.println(size(empty()));
        Comparator<Integer> d;
        d = rev();
        System.out.println(d.compare(1, 2));
        List<Map.Entry<String, Integer>> es = new ArrayList<>(List.of(Map.entry("x", 2), Map.entry("y", 1)));
        es.sort(byValue());
        System.out.println(es);
        String s = nothing();
        System.out.println(s);
        Box<String> b = Box.none();
        System.out.println(b.v);
        Box<Integer> e = Box.of("abc").map(q -> q.length());
        System.out.println(e.v + 1);
        List<Object> os = listOf(2, () -> "z");
        System.out.println(os);
        Object o = pick("a", 1);
        System.out.println(o);
        sort(xs, rev());
        System.out.println(xs);
        List<String> t = xs.isEmpty() ? empty() : xs;
        System.out.println(t);
        System.out.println(Main.<String>empty().size());
        Comparator<String> k = Main.rev();
        System.out.println(k.compare("a", "b"));
    }
}
