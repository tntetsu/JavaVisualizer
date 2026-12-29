import java.util.*;
import java.util.stream.*;
public class Main {
    static int sum(List<Integer> xs) { int s = 0; for (int x : xs) s += x; return s; }
    int id = 3;
    Main() {
        class Init { int v = id + 1; void set() { id = v * 2; } }
        new Init().set();
    }
    void hello() { System.out.println("hello " + id); }
    void run() {
        class Caller { void go() { hello(); Main.this.hello(); id++; } }
        new Caller().go();
        System.out.println(id);
    }
    static int fact;
    static { class S { int f(int n) { return n < 2 ? 1 : n * f(n - 1); } } fact = new S().f(5); }
    public static void main(String[] args) {
        System.out.println(sum(new ArrayList<>() {{ add(1); add(5); }}));
        Map<String, Integer> m = new HashMap<String, Integer>() {{ put("a", 1); }};
        System.out.println(m.get("a") + fact);
        new Main().run();
        class Node { int v; Node next; Node(int v, Node next) { this.v = v; this.next = next; } }
        Node h = null;
        for (int i = 0; i < 3; i++) h = new Node(i, h);
        for (Node n = h; n != null; n = n.next) System.out.print(n.v + " ");
        System.out.println();
        record Score(String name, int pt) { }
        List<Score> ss = Stream.of("a", "bb", "ccc").map(s -> new Score(s, s.length())).filter(s -> s.pt() > 1).collect(Collectors.toList());
        System.out.println(ss);
        System.out.println(ss.stream().sorted(Comparator.comparing(Score::pt).reversed()).map(Score::name).collect(Collectors.joining(",")));
        enum Lv { LOW, HIGH; Lv flip() { return this == LOW ? HIGH : LOW; } }
        Lv l = Lv.LOW.flip();
        switch (l) { case LOW -> System.out.println("low"); case HIGH -> System.out.println("high"); }
        for (Lv x : Lv.values()) System.out.print(x + " ");
        System.out.println();
        class P implements Comparable<P> {
            final int k; P(int k) { this.k = k; }
            public int compareTo(P o) { return Integer.compare(k, o.k); }
            @Override public boolean equals(Object o) { return o instanceof P && ((P) o).k == k; }
            @Override public int hashCode() { return k; }
            @Override public String toString() { return "P" + k; }
        }
        List<P> ps = new ArrayList<>(List.of(new P(3), new P(1)));
        Collections.sort(ps);
        System.out.println(ps + " " + ps.contains(new P(3)) + " " + new HashSet<>(ps).size());
        Runnable r = () -> { class Q { String s() { return "q" + ps.size(); } } System.out.println(new Q().s()); };
        r.run();
        class MyEx extends RuntimeException { MyEx(String s) { super(s + ps.size()); } }
        try { throw new MyEx("e"); } catch (MyEx e) { System.out.println(e + " " + e.getMessage()); }
        P[] arr = { new P(5), new P(4) };
        Arrays.sort(arr);
        System.out.println(Arrays.toString(arr));
        abstract class Base { abstract int f(); int g() { return f() * ps.size(); } }
        class D1 extends Base { int f() { return arr.length; } }
        Base b = new D1();
        System.out.println(b.g());
        System.out.println(new Object() { int z = b.g() + 1; }.z);
        interface Greeter { String hi(String n); default Greeter twice() { return n -> hi(hi(n)); } }
        Greeter g = n -> "hi " + n;
        System.out.println(g.twice().hi("x"));
        { class Inner { int a = 1; } System.out.println(new Inner().a); }
        Thread t = new Thread() {{ setName("w"); }};
        System.out.println(t.getName());
    }
}
