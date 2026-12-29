import java.util.*;
import java.util.function.*;

// 匿名クラス（ADR-028）：フィールド・上のコンストラクタの引数・外側の変数とフィールド・入れ子・名前の隠れ方
public class Main {
    interface Shape {
        double area();
        default String info() { return "area " + area(); }
    }
    interface Op<A, B> {
        B run(A a);
        default Op<A, String> show() {
            Op<A, B> self = this;
            return new Op<A, String>() {
                public String run(A a) { return "<" + self.run(a) + ">"; }
            };
        }
    }
    static abstract class Animal {
        String name;
        int legs;
        Animal(String n, int legs) { name = n; this.legs = legs; System.out.println("made " + name + cry()); }
        abstract String cry();
        public String toString() { return name + legs + cry(); }
    }
    static class Box<T> {
        T v;
        Box(T v) { this.v = v; }
        T get() { return v; }
    }

    static int made = 0;
    static String title = "T";
    static Object unit = new Object() { public String toString() { return "unit" + title; } };
    private int base = 10;
    String name = "outer";

    int next() { return ++base; }
    static int sq(int x) { return x * x; }
    public String toString() { return "Main(" + base + ")"; }

    Supplier<Integer> counter(int k) {
        return new Supplier<>() {
            int calls = 0;
            public Integer get() {
                calls++;
                base++;
                next();
                return base * k + calls + sq(2) + Main.this.base;
            }
        };
    }
    Object nested(String p) {
        return new Object() {
            String name = "in";
            public String toString() {
                Object o = new Object() {
                    int z = 3;
                    public String toString() { made++; return name + p + base + z + title + Main.this.name + next() + hash(); }
                    int hash() { return z + p.length(); }
                };
                return "[" + o + "]";
            }
        };
    }
    void nulls() {
        Runnable r = new Runnable() {
            public void run() {
                try { name.length(); } catch (NullPointerException e) { System.out.println(e.getMessage()); }
                new Object() {
                    void f() {
                        try { Main.this.name.length(); } catch (NullPointerException e) { System.out.println(e.getMessage()); }
                    }
                }.f();
            }
        };
        r.run();
    }

    public static void main(String[] args) {
        Shape s = new Shape() {
            double r = 2, q;
            public double area() { q = r; return r * q; }
        };
        System.out.println(s.info() + " " + unit);

        Main m = new Main();
        Supplier<Integer> c = m.counter(3);
        c.get();
        System.out.println(c.get() + " " + m);
        System.out.println(m.nested("p") + " " + m.nested("qq") + made);

        final int min = 2;
        String suffix = "!";
        Animal a = new Animal("Pochi", 4) { String x = "x"; String cry() { return " wan" + suffix + legs + x; } };
        System.out.println(a);
        Animal[] zoo = { a, new Animal("Piyo", 2) {
            int n = legs * 2;
            String cry() { return name + n; }
            public String toString() { return "*" + super.toString(); }
        } };
        System.out.println(Arrays.toString(zoo));

        System.out.println(new Box<String>("q") { String get() { return super.get() + v + "!"; } }.get()
            + new Box<>(5) { Integer get() { return v + 1; } }.get());
        Op<Integer, Integer> dbl = new Op<>() { public Integer run(Integer x) { return x * 2; } };
        System.out.println(dbl.show().run(21) + dbl.run(4));

        var o = new Object() { int n = 1; int inc(int by) { n += by; return n; } };
        o.inc(4);
        o.n++;
        System.out.println(o.n);

        Runnable[] rs = new Runnable[3];
        for (int i = 0; i < 3; i++) {
            int j = i;
            rs[i] = new Runnable() { int runs = j; public void run() { runs += j; System.out.print(j + ":" + runs + " "); } };
        }
        for (int i = 0; i < 6; i++) {
            rs[i / 2].run();
        }
        System.out.println();

        Runnable inLambda = () -> {
            String t = "L";
            new Runnable() {
                public void run() { Supplier<String> z = () -> t + suffix + this.getN(); System.out.println(z.get()); }
                int getN() { return min; }
            }.run();
        };
        inLambda.run();

        Object hide = new Object() {
            int f(int min) { int suffix = min; return suffix; }
            public String toString() { return "" + f(8) + min; }
        };
        System.out.println(hide + " " + (s instanceof Shape) + ((Object) s instanceof Runnable));

        String nul = null;
        Object bad = new Object() { public String toString() { return "" + nul.length(); } };
        try { bad.toString(); } catch (NullPointerException e) { System.out.println(e.getMessage()); }
        Main mm = new Main();
        mm.name = null;
        mm.nulls();
    }
}
