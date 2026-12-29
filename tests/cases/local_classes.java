import java.util.*;
import java.util.function.*;

public class Main {
    interface Shape { double area(); }
    int base = 10;
    static int made = 0;

    static int total(int[] xs, int rate) {
        class Item {
            final int price;
            Item(int price) { this.price = price; made++; }
            int tax() { return price * rate / 100; }
        }
        int sum = 0;
        for (int x : xs) {
            Item it = new Item(x);
            sum += it.price + it.tax();
        }
        return sum;
    }

    Supplier<Integer> counter(int step) {
        class Counter {
            int n = step;
            { n += base; }
            int next() { n += step; base++; return n; }
            Counter copy() { Counter c = new Counter(); c.n = n; return c; }
        }
        Counter c = new Counter();
        c.next();
        Counter d = c.copy();
        return () -> new Counter().next() + d.next();
    }

    static List<Supplier<String>> makers() {
        List<Supplier<String>> out = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            int k = i * 10;
            class Tag {
                public String toString() { return "tag" + k; }
            }
            out.add(() -> new Tag().toString());
        }
        return out;
    }

    static int depth(int n) {
        class Node { int v = n; int get() { return v * 2; } }
        Node a = new Node();
        if (n > 0) depth(n - 1);
        return a.get();
    }

    static <T extends Comparable<T>> T best(List<T> xs) {
        class Best {
            T v = xs.get(0);
            void see(T x) { if (x.compareTo(v) > 0) v = x; }
        }
        Best b = new Best();
        for (T x : xs) {
            b.see(x);
        }
        return b.v;
    }

    public static void main(String[] args) {
        System.out.println(total(new int[] { 100, 250 }, 10) + " " + made);
        Main m = new Main();
        Supplier<Integer> s = m.counter(3);
        System.out.println(s.get() + " " + s.get() + " " + m.base);
        for (Supplier<String> t : makers()) System.out.println(t.get());
        System.out.println(depth(2) + " " + best(List.of(3, 9, 4)) + " " + best(List.of("b", "a")));

        class Animal {
            String name;
            Animal(String name) { this.name = name; }
            String say() { return name + "?"; }
        }
        String mark = "!";
        class Dog extends Animal {
            Dog(String n) { super(n); }
            String say() { return "wan " + super.say() + mark; }
        }
        Animal a = new Dog("Pochi");
        System.out.println(a.say() + " " + (a instanceof Dog));
        Animal b = new Animal("Tama") { String say() { return "nya " + name + mark; } };
        System.out.println(b.say());

        class Pair<A, B> {
            A a; B b;
            Pair(A a, B b) { this.a = a; this.b = b; }
            Pair<B, A> swap() { return new Pair<>(b, a); }
        }
        Pair<String, Integer> p = new Pair<>("x", 1);
        System.out.println(p.swap().a + p.b);

        record Point(int x, int y) { int sum() { return x + y; } }
        enum Color { RED, GREEN }
        interface Op { int apply(int v); }
        Op twice = v -> v * 2;
        System.out.println(new Point(1, 2) + " " + new Point(3, 4).sum() + " " + Color.GREEN.ordinal() + " " + twice.apply(4));
        Function<String, Animal> mk = Animal::new;
        System.out.println(mk.apply("Kuro").say());
        Shape sq = new Shape() { public double area() { class H { double v = 2.5; } return new H().v; } };
        System.out.println(sq.area());
        System.out.println(new Dog("z").getClass().getName() + " " + a.getClass().getSimpleName());
    }
}
