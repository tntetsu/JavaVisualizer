// ラムダ式の値の型（どのインターフェースに入れたか）を instanceof・多重定義で見る（ADR-031）
import java.util.*;
import java.util.function.*;
public class Main {
    interface Greeter {
        String greet(String n);
        default Greeter twice() { return n -> greet(greet(n)); }
    }
    interface Loud extends Greeter { }
    static String which(Runnable r) { return "runnable"; }
    static String which(Supplier<String> s) { return "supplier " + s.get(); }
    static Iterable<Integer> range(int a, int b) {
        return () -> new Iterator<Integer>() {
            int i = a;
            public boolean hasNext() { return i < b; }
            public Integer next() { return i++; }
        };
    }
    public static void main(String[] args) throws Exception {
        System.out.println(which((Runnable) () -> { }) + " " + which((Supplier<String>) () -> "s"));
        System.out.println(((Greeter) n -> n + "!").twice().greet("a"));
        Object o = (Loud) n -> n;
        System.out.println((o instanceof Greeter) + " " + (o instanceof Loud) + " " + (o instanceof Function));
        Object p = ((Predicate<String>) String::isEmpty).negate();
        System.out.println((p instanceof Predicate) + " " + ((Predicate<String>) p).test("q"));
        Object c = Comparator.comparing(String::length);
        System.out.println((c instanceof Comparator) + " " + (c instanceof Runnable));
        Object u = (UnaryOperator<Integer>) x -> x * 2;
        System.out.println((u instanceof Function) + " " + ((Function<Integer, Integer>) u).apply(4));
        Object made = (Supplier<List<String>>) ArrayList::new;
        System.out.println((made instanceof Supplier) + " " + (made instanceof Function));
        int total = 0;
        for (int v : range(2, 5)) {
            total += v;
        }
        System.out.println(total);
        range(0, 3).forEach(v -> System.out.print(v + ","));
        System.out.println();
        Object it = range(0, 1);
        System.out.println(it instanceof Iterable);
        try (AutoCloseable r = () -> System.out.println("closed")) {
            System.out.println("body");
        }
        Comparable<String> cmp = s -> s.length();
        System.out.println(cmp.compareTo("abc"));
        callIt(((Runnable) () -> System.out.println("deep")));
    }
    static void callIt(Runnable r) { r.run(); }
}
