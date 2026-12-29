import java.math.BigInteger;
import java.util.*;
import java.util.function.*;

// == と != で比べられる型の組（ADR-037）。コンパイルエラーにしてはいけないもの
public class Main {
    interface Shape {}
    interface Named {}
    static class Animal { boolean same(Object o) { return this == o; } }
    static class Dog extends Animal implements Shape {}
    static final class Box<T> {
        T v;
        Box(T v) { this.v = v; }
        boolean holds(T x) { return v == x; }
        boolean empty() { return v == null; }
        boolean sameBox(Box<?> o) { return this == o; }
    }
    enum Color implements Named { RED, GREEN }

    static <T extends Comparable<T>> boolean eq(T a, T b) { return a == b; }

    public static void main(String[] args) {
        Animal a = new Dog();
        Dog d = (Dog) a;
        Shape s = d;
        Named nm = Color.RED;
        Object o = d;
        System.out.println((a == d) + " " + (s == a) + " " + (o == s) + " " + (nm == a) + " " + a.same(d));
        System.out.println((nm == Color.RED) + " " + (Color.RED != Color.GREEN) + " " + (nm == s));
        String str = "x";
        Comparable<String> cs = str;
        Object so = str;
        System.out.println((cs == str) + " "  + (so == str) + " " + (str != null));
        Integer w = 5;
        Number n = w;
        int i = 5;
        char c = 'A';
        Boolean bb = true;
        System.out.println((n == w) + " " + (w == i) + " " + (i == 5.0) + " " + (c == 65) + " " + (w == 5L) + " " + (bb == true));
        List<Integer> li = new ArrayList<>();
        ArrayList<Integer> al = new ArrayList<>();
        Collection<Integer> co = li;
        System.out.println((li == al) + " " + (co == li) + " " + (al == null));
        int[] x = {1};
        int[] y = x;
        Object ao = x;
        Animal[] as = new Dog[1];
        Dog[] ds = new Dog[1];
        System.out.println((x == y) + " " + (ao == x) + " " + (as == ds) + " " + (as[0] == null));
        BigInteger one = BigInteger.valueOf(1);
        Object bo = one;
        Number bn = one;
        Comparable<BigInteger> bc = one;
        System.out.println((one == BigInteger.ONE) + " " + (bo == one) + " " + (bn == one) + " " + (bc == one));
        Box<String> b = new Box<>("x");
        System.out.println(b.holds(str) + " " + b.empty() + " " + b.sameBox(b) + " " + eq("p", "p"));
        System.out.println((a.getClass() == Dog.class) + " " + (a.getClass() == d.getClass()) + " " + (o.getClass() != str.getClass()));
        Runnable r = null;
        Supplier<String> su = () -> "k";
        System.out.println((r == null) + " " + (su == null) + " " + (su.get() == "k"));
        Map<String, Integer> m = new HashMap<>();
        m.put("k", 1);
        for (Map.Entry<String, Integer> e : m.entrySet()) System.out.println((e.getKey() == "k") + " " + (e.getValue() == 1) + " " + (m.get("z") == null));
        Exception ex = new IllegalStateException("m");
        RuntimeException re = (RuntimeException) ex;
        System.out.println((ex == re) + " " + (ex.getCause() == null) + " " + (Thread.currentThread() == null));
        System.out.println((null == null) + " " + ((Object) "a" == (Object) w));
    }
}
