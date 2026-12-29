// 引数・List.of の要素の型を、入れる先の型に合わせて決める（ADR-032）
import java.util.*;
import java.util.function.*;
public class Main {
    static class Box<T> {
        T v;
        Box(T v) { this.v = v; }
        static <T> Box<T> of(T v) { return new Box<>(v); }
    }
    static class IntBox<U> extends Box<Integer> {
        U u;
        IntBox() { super(1); }
        static <U> IntBox<U> make() { return new IntBox<>(); }
    }
    static <T> List<T> empty() { return new ArrayList<>(); }
    static <T> List<T> one(T a) { return new ArrayList<>(List.of(a)); }
    static <T> List<T> copy(List<T> a) { return new ArrayList<>(a); }
    static <T extends Comparable<T>> T least() { return null; }
    static <T> T or(T a, T b) { return a == null ? b : a; }
    static <K, V> Map<K, V> map() { return new HashMap<>(); }
    static <T> ArrayList<T> array() { return new ArrayList<>(); }
    static void nums(List<Number> xs) { System.out.println(xs); }
    public static void main(String[] args) {
        nums(List.of(1, 2));
        nums(one(1));
        nums(Arrays.asList(1, 2.5));
        List<Number> x = List.of(1, 2.5);
        System.out.println(x);
        List<Object> o = one(1);
        o.add("s");
        System.out.println(o);
        List<Number> c = copy(List.of(1));
        System.out.println(c);
        Object n = least();
        System.out.println(n);
        Map<String, List<Integer>> m = map();
        m.put("a", one(3));
        System.out.println(m);
        Box<Object> b = Box.of("s");
        System.out.println(b.v);
        Box<Integer> i = IntBox.make();
        System.out.println(i.v);
        List<Integer> xs = or(null, one(4));
        System.out.println(xs);
        Supplier<List<String>> s = () -> empty();
        System.out.println(s.get());
        List<List<Integer>> q = one(one(1));
        System.out.println(q);
        List<? super Integer> w = empty();
        w.add(1);
        System.out.println(w);
        Collection<String> k = array();
        k.add("q");
        System.out.println(k);
        long d = or(1, 2);
        System.out.println(d);
        Comparable<String> p = "a";
        System.out.println(p.compareTo("b"));
        Object z = "text";
        System.out.println((z instanceof Comparable) + " " + (or("a", "b") instanceof String));
    }
}
