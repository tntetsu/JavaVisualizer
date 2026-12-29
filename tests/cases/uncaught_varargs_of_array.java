import java.util.*;
import java.util.stream.*;

// 配列を 1 つ渡した List.of・Set.of・Stream.of は、要素の並びになる（ADR-038 で直した）
public class Main {
    int count(List<Integer> xs, Map<String, Integer> m, StringBuilder sb, int[] a, Integer w, String s, Object o) { return 0; }

    public static void main(String[] args) {
        String[] a = { "x", "y" };
        Integer[] w = { 3, 1, 2 };
        List<String> l = List.of(a);
        System.out.println(l + " " + l.size() + " " + List.of(w).contains(1));
        System.out.println(Stream.of(a).collect(Collectors.joining("-")) + " " + Stream.of(w).sorted().toList());
        a[0] = "z";
        System.out.println(l + " " + List.of(new int[] { 1 }).size() + " " + new TreeSet<>(Set.of(w)));
        int sum = 0;
        for (int x : List.of(w)) sum += x;
        System.out.println(sum + " " + w.getClass().getName());
        Main none = null;
        none.count(null, null, null, null, null, null, null);
    }
}
