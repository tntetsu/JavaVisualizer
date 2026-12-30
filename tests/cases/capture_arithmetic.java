import java.util.*;
public class Main {
    static class V<T> { T x; V(T x) { this.x = x; } T get() { return x; } }
    public static void main(String[] args) {
        V<? extends Integer> v = new V<Integer>(3);
        System.out.println(v.get() + 1);
        V<? extends Number> w = new V<Double>(2.5);
        System.out.println(w.get().intValue() + v.get() * 2);
        List<? extends Integer> l = List.of(4, 5);
        int s = 0;
        for (int i = 0; i < l.size(); i++) s += l.get(i);
        System.out.println(s - l.get(0) + " " + (l.get(1) > v.get()) + " " + (-v.get()));
        V<? extends Character> c = new V<Character>('a');
        System.out.println(c.get() + 1);
        V<? extends Boolean> b = new V<Boolean>(true);
        System.out.println(!b.get() || b.get());
        int k = v.get();
        double d = v.get();
        k += v.get();
        System.out.println(k + " " + d);
        int[] arr = { 10, 20, 30, 40 };
        System.out.println(arr[v.get()] + " " + (b.get() ? "y" : "n") + " " + (v.get() == 3) + " " + (v.get() << 1) + " " + (~v.get()));
        if (b.get() && v.get() >= 3) System.out.println("ok");
        while (!b.get()) { }
        long big = v.get() * 1000000000L;
        String str = "v=" + v.get() + c.get();
        System.out.println(big + " " + str + " " + Math.max(v.get(), 2) + " " + (char) (c.get() + 1));
        System.out.println(pick(new V<Integer>(5)) + " " + twice(6));
    }
    static int pick(V<? extends Integer> p) { int r = p.get(); r *= p.get(); return r - p.get() % 2; }
    static <T extends Integer> int twice(T t) { return t * 2 + (t > 5 ? 1 : 0);
    }
}
