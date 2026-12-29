import java.util.*;

public class Main {
    static class P implements Comparable<P> {
        final int k;
        P(int k) { this.k = k; }
        public int compareTo(P o) { return Integer.compare(k, o.k); }
        public String toString() { return "P" + k; }
    }
    enum Size { SMALL, LARGE }

    public static void main(String[] args) {
        P[] two = { new P(5), new P(4) };
        Arrays.sort(two);
        System.out.println(Arrays.toString(two));
        P[] some = { new P(9), new P(4), new P(7), new P(1) };
        Arrays.sort(some, 0, 3);
        System.out.println(Arrays.toString(some));
        Size[] sizes = { Size.LARGE, Size.SMALL };
        Arrays.sort(sizes);
        System.out.println(Arrays.toString(sizes));
        double[] ds = { 0.0, Double.NaN, -0.0, -1.5 };
        Arrays.sort(ds);
        System.out.println(Arrays.toString(ds));
        long[] ls = { 9007199254740993L, 9007199254740992L };
        Arrays.sort(ls);
        System.out.println(Arrays.toString(ls));
        P[] hole = { new P(5), null };
        try {
            Arrays.sort(hole);
        } catch (NullPointerException e) {
            System.out.println("NullPointerException");
        }
        Object[] mixed = { 3, "a" };
        try {
            Arrays.sort(mixed);
        } catch (ClassCastException e) {
            System.out.println("ClassCastException");
        }
        Object[] plain = { new Object(), new Object() };
        try {
            Arrays.sort(plain);
        } catch (ClassCastException e) {
            System.out.println("ClassCastException");
        }
    }
}
