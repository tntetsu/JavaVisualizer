import java.util.*;
import java.util.function.*;

public class Main {
    static void overflow(String name, Runnable r) {
        try {
            r.run();
            System.out.println(name + " ok");
        } catch (ArithmeticException e) {
            System.out.println(name + " " + e.getMessage());
        }
    }

    public static void main(String[] args) {
        int max = Integer.MAX_VALUE, min = Integer.MIN_VALUE;
        long lmax = Long.MAX_VALUE, lmin = Long.MIN_VALUE;
        // あふれないとき（int・long・混ざった形・char・ラッパー型）
        int a = Math.addExact(max - 1, 1);
        long b = Math.addExact(max, 1L);
        Integer boxed = 20;
        System.out.println(a + " " + b + " " + Math.addExact(boxed, 'a') + " " + Math.addExact(lmax, -1));
        System.out.println(Math.subtractExact(min + 1, 1) + " " + Math.subtractExact(0L, lmax));
        System.out.println(Math.multiplyExact(46340, 46340) + " " + Math.multiplyExact(3000000000L, 3) + " " + Math.multiplyExact(-1, max));
        System.out.println(Math.incrementExact(6) + " " + Math.incrementExact(6L) + " " + Math.decrementExact(6) + " " + Math.decrementExact(-6L));
        System.out.println(Math.negateExact(5) + " " + Math.negateExact(0) + " " + Math.negateExact(lmax));
        System.out.println(Math.toIntExact(2147483647L) + " " + Math.toIntExact(7) + " " + Math.absExact(-8) + " " + Math.absExact(-9L));
        // あふれるとき
        overflow("add int", () -> Math.addExact(max, 1));
        overflow("add int min", () -> Math.addExact(min, -1));
        overflow("add long", () -> Math.addExact(lmax, 1));
        overflow("subtract int", () -> Math.subtractExact(min, 1));
        overflow("subtract long", () -> Math.subtractExact(lmin, 1L));
        overflow("multiply int", () -> Math.multiplyExact(46341, 46341));
        overflow("multiply int big", () -> Math.multiplyExact(max, max));
        overflow("multiply long", () -> Math.multiplyExact(lmax, 2));
        overflow("multiply long min", () -> Math.multiplyExact(lmin, -1L));
        overflow("increment int", () -> Math.incrementExact(max));
        overflow("increment long", () -> Math.incrementExact(lmax));
        overflow("decrement int", () -> Math.decrementExact(min));
        overflow("decrement long", () -> Math.decrementExact(lmin));
        overflow("negate int", () -> Math.negateExact(min));
        overflow("negate long", () -> Math.negateExact(lmin));
        overflow("toInt", () -> Math.toIntExact(2147483648L));
        overflow("toInt min", () -> Math.toIntExact(-2147483649L));
        overflow("abs int", () -> Math.absExact(min));
        overflow("abs long", () -> Math.absExact(lmin));
        // メソッド参照
        BinaryOperator<Integer> add = Math::addExact;
        System.out.println(add.apply(3, 4));
        List<Integer> xs = List.of(3, 9, 5);
        System.out.println(xs.stream().reduce(0, Math::addExact) + " " + xs.stream().reduce(0, Math::max));
        System.out.println(xs.stream().map(Math::negateExact).map(Math::abs).toList());
        Integer none = null;
        try {
            System.out.println(Math.addExact(none, 1));
        } catch (NullPointerException e) {
            System.out.println("null");
        }
    }
}
