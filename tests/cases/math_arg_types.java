import java.util.*;
import java.util.function.*;

public class Main {
    static void npe(String name, Runnable r) {
        try {
            r.run();
            System.out.println(name + " ok");
        } catch (NullPointerException e) {
            System.out.println(name + " null");
        }
    }

    public static void main(String[] args) {
        // floorMod(long, int) は int、floorDiv(long, int) は long
        Long p = -7L;
        int q = Math.floorMod(p, 4);
        long r = Math.floorDiv(p, 2);
        System.out.println(q + " " + r + " " + Math.floorMod(7, -4L) + " " + Math.floorMod(-7L, 4L));
        // char・ラッパー型・混ざった型
        Integer i = 9;
        Double d = 2.5;
        System.out.println(Math.sqrt('a') + " " + Math.sqrt(i) + " " + Math.max(i, d) + " " + Math.max('a', 5) + " " + Math.min(3L, i));
        System.out.println(Math.abs('a') + " " + Math.abs(d) + " " + Math.round(d) + " " + Math.round(i) + " " + Math.pow(i, 2));
        int rounded = Math.round(7L);
        System.out.println(rounded);
        List<? extends Integer> xs = List.of(4, 9);
        System.out.println(Math.max(xs.get(0), xs.get(1)) + Math.sqrt(xs.get(0)));
        // メソッド参照
        Function<Integer, Double> root = Math::sqrt;
        BinaryOperator<Double> big = Math::max;
        System.out.println(root.apply(16) + " " + big.apply(1.5, 0.5));
        System.out.println(List.of(1.0, 4.0).stream().map(Math::sqrt).toList());
        // null のラッパー型
        Integer none = null;
        Double nod = null;
        npe("floorMod", () -> Math.floorMod(none, 2));
        npe("max", () -> Math.max(1, none));
        npe("sqrt", () -> Math.sqrt(nod));
        npe("abs", () -> Math.abs(none));
        npe("round", () -> Math.round(nod));
    }
}
