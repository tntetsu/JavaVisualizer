import java.util.*;
import java.util.function.*;

public class Main {
    static class Box<T> {
        T value;

        Box(T value) {
            this.value = value;
        }

        T get() {
            return value;
        }
    }

    static double sum(List<? extends Number> xs) {
        double s = 0;
        for (Number x : xs) {
            s += x.doubleValue();
        }
        return s;
    }

    static void printAll(List<?> xs) {
        for (Object x : xs) {
            System.out.print(x + " ");
        }
        System.out.println(xs.size());
    }

    static void addOnes(List<? super Integer> out, int n) {
        for (int i = 0; i < n; i++) {
            out.add(1);
        }
    }

    static <T extends Comparable<? super T>> T maxOf(List<? extends T> xs) {
        T best = xs.get(0);
        for (T x : xs) {
            if (x.compareTo(best) > 0) {
                best = x;
            }
        }
        return best;
    }

    static int boxedInt(Box<? extends Number> b) {
        Number n = b.get();
        return n.intValue() * 2;
    }

    static <T, R> List<R> mapAll(List<? extends T> xs, Function<? super T, ? extends R> f) {
        List<R> out = new ArrayList<>();
        for (T x : xs) {
            out.add(f.apply(x));
        }
        return out;
    }

    public static void main(String[] args) {
        List<Integer> a = List.of(1, 2, 3);
        List<Double> b = List.of(1.5, 2.5);
        System.out.println(sum(a) + " " + sum(b));
        printAll(List.of("x", "y"));
        List<Number> nums = new ArrayList<>();
        addOnes(nums, 2);
        nums.addAll(b);
        List<Object> objs = new ArrayList<>();
        addOnes(objs, 1);
        System.out.println(nums + " " + objs);
        System.out.println(maxOf(a) + " " + maxOf(List.of("b", "c", "a")));
        List<? extends Number> ro = a;
        Number first = ro.get(0);
        var second = ro.get(1);
        System.out.println(first + " " + second + " " + ro.contains(3));
        System.out.println(boxedInt(new Box<>(21)) + " " + boxedInt(new Box<Double>(1.9)));
        Function<Object, String> show = o -> "<" + o + ">";
        System.out.println(mapAll(a, show));
        Map<String, ? extends Number> m = new TreeMap<>(Map.of("p", 1, "q", 2.5));
        for (Map.Entry<String, ? extends Number> e : m.entrySet()) {
            System.out.println(e.getKey() + "=" + e.getValue());
        }
        Number n = 7;
        System.out.println(n instanceof Integer);
    }
}
