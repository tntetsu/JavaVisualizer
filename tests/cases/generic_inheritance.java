import java.util.*;

public class Main {
    static class Box<T> {
        T x;

        Box(T x) {
            this.x = x;
        }

        T get() {
            return x;
        }

        void set(T v) {
            x = v;
        }
    }

    static class IntBox extends Box<Integer> {
        IntBox(int v) {
            super(v);
        }

        int twice() {
            return get() * 2;
        }
    }

    static class Pair<A, B> extends Box<A> {
        B second;

        Pair(A a, B b) {
            super(a);
            second = b;
        }

        B getSecond() {
            return second;
        }
    }

    interface Shape<T> {
        T area();
    }

    interface Named<T> extends Shape<T> {
        default String name() {
            return "shape:" + area();
        }
    }

    static class Sq implements Named<Double> {
        double s;

        Sq(double s) {
            this.s = s;
        }

        public Double area() {
            return s * s;
        }
    }

    interface Combiner<T> {
        T combine(T a, T b);
    }

    static <T> T fold(List<T> xs, T init, Combiner<T> c) {
        T acc = init;
        for (T x : xs) {
            acc = c.combine(acc, x);
        }
        return acc;
    }

    public static void main(String[] args) {
        IntBox b = new IntBox(4);
        b.set(5);
        System.out.println(b.twice() + " " + b.get());
        Pair<String, Integer> p = new Pair<>("a", 2);
        String first = p.get();
        int sec = p.getSecond() + 1;
        System.out.println(first + sec);
        Box<Integer> asBox = b;
        System.out.println(asBox.get() + 1);
        Sq sq = new Sq(1.5);
        Shape<Double> sh = sq;
        System.out.println(sq.name() + " " + (sh.area() + 1));
        System.out.println(fold(List.of(1, 2, 3), 0, (x, y) -> x + y));
        Combiner<String> cat = (x, y) -> x + y;
        System.out.println(fold(List.of("a", "b"), ">", cat));
    }
}
