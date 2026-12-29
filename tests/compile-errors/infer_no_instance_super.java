import java.util.*; import java.util.function.*; import java.util.stream.*;
public class Main {
    static class Box<T> { T v; Box(T v) { this.v = v; } static <T> Box<T> of(T v) { return new Box<>(v); } static <A> Box<A> none() { return new Box<>(null); } }
    static class IntBox<U> extends Box<Integer> { U u; IntBox() { super(1); } static <U> IntBox<U> mk() { return new IntBox<>(); } }
    static <T> List<T> empty() { return new ArrayList<>(); }
    static <T> List<T> mk(T a) { return new ArrayList<>(List.of(a)); }
    static void nums(List<Number> xs) { System.out.println(xs); }
    static <T> T or(T a, T b) { return a == null ? b : a; }
    @SuppressWarnings("unchecked") static <T> T[] arr(T... xs) { return xs; }
    static <K, V> Map<K, V> map() { return new HashMap<>(); }
    public static void main(String[] args) {
        Box<String> b = IntBox.mk(); System.out.println(b.v);
    }
}
