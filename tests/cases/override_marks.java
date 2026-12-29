import java.util.*;
import java.util.function.*;

// @Override を正しく付けた形は、どれもそのまま動く（ADR-029）
public class Main {
    interface Greeter { String greet(String n); default int size() { return 1; } }
    interface Polite extends Greeter { @Override String greet(String n); @Override String toString(); }
    static abstract class Base<T> { abstract T make(T a, List<T> xs); void put(T t) { } protected int n() { return 1; } }
    static class Sub extends Base<String> {
        @Override String make(String a, List<String> xs) { return a + xs; }
        @Override void put(String s) { System.out.println("put " + s); }
        @Override public int n() { return 2; }
    }
    static class Raw extends Sub { @Override String make(String a, List xs) { return "raw" + a; } }
    static class Gen { <T> T id(T t) { return t; } }
    static class Gen2 extends Gen { @Override <U> U id(U u) { System.out.println("id"); return u; } }
    record Point(int x, int y) {
        @Override public int x() { return x + 100; }
        @Override public String toString() { return "P" + x + y; }
        @Override public boolean equals(Object o) { return true; }
        @Override public int hashCode() { return 1; }
    }
    enum Color { RED; @Override public String toString() { return "red"; } }
    static class Num implements Comparable<Num>, Greeter {
        int v;
        @Override public int compareTo(Num o) { return v - o.v; }
        @Override public String greet(String n) { return "hi " + n; }
        @Override public int size() { return 9; }
    }
    static class MyEx extends RuntimeException { @Override public String getMessage() { return "mine"; } }
    static class Worker extends Thread { @Override public void run() { System.out.println("run"); } }
    static class Cmp implements Comparator<String> { @Override public int compare(String a, String b) { return b.compareTo(a); } }
    static class Res implements AutoCloseable { @java.lang.Override public void close() { System.out.println("close"); } }
    static class Up implements Function<String, Integer>, Supplier<String> {
        @Override public Integer apply(String s) { return s.length(); }
        @Override public String get() { return "g"; }
    }
    static class Count implements Iterable<Integer> {
        @Override public Iterator<Integer> iterator() {
            return new Iterator<>() {
                int i = 0;
                @Override public boolean hasNext() { return i < 2; }
                @Override public Integer next() { return i++; }
            };
        }
    }
    void over(int a) { }
    void over(long a) { }
    void over(int a, int b) { }
    int over;

    public static void main(String[] args) throws Exception {
        Sub s = new Sub();
        System.out.println(s.make("a", List.of("b")) + s.n() + new Raw().make("c", null));
        s.put("p");
        System.out.println(new Gen2().id(3) + " " + new Point(1, 2) + new Point(1, 2).x() + Color.RED);
        Num n = new Num();
        System.out.println(n.compareTo(n) + n.greet("x") + n.size());
        Worker w = new Worker();
        w.start();
        w.join();
        try (Res r = new Res()) {
            System.out.println(new Up().apply("abc") + new Up().get());
        }
        for (int i : new Count()) System.out.println(i);
        try {
            throw new MyEx();
        } catch (MyEx e) {
            System.out.println(e.getMessage());
        }
        System.out.println(new Cmp().compare("a", "b"));
    }
}
