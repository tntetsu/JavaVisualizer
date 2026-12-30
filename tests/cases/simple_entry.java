import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

// AbstractMap.SimpleEntry・SimpleImmutableEntry（キーと値の組。ADR-039。台帳 XR-085）
public class Main {
    static AbstractMap.SimpleEntry<String, Integer> pair(String k, int v) {
        return new AbstractMap.SimpleEntry<>(k, v);
    }

    static int total(List<Map.Entry<String, Integer>> list) {
        int sum = 0;
        for (Map.Entry<String, Integer> e : list) {
            sum += e.getValue();
        }
        return sum;
    }

    public static void main(String[] args) {
        AbstractMap.SimpleEntry<String, Integer> e = new AbstractMap.SimpleEntry<>("a", 1);
        Map.Entry<String, Integer> same = e;
        Map.Entry<String, Integer> copy = new AbstractMap.SimpleEntry<String, Integer>(e);
        System.out.println(e + " " + e.getKey() + " " + e.getValue() + " " + e.equals(copy) + " " + (e == copy) + " " + e.hashCode());
        Integer old = e.setValue(5);
        System.out.println(old + " " + e + " " + same + " " + copy + " " + e.equals(copy));
        System.out.println(e.equals(Map.entry("a", 5)) + " " + Map.entry("a", 5).equals(e));

        var none = new AbstractMap.SimpleEntry<String, Integer>(null, null);
        System.out.println(none + " " + none.hashCode() + " " + none.getClass().getName() + " " + none.getClass().getSimpleName());

        Map.Entry<String, Integer> fixed = new AbstractMap.SimpleImmutableEntry<>("z", 9);
        System.out.println(fixed + " " + fixed.getClass().getName() + " " + fixed.equals(pair("z", 9)));
        try {
            fixed.setValue(1);
        } catch (UnsupportedOperationException x) {
            System.out.println("unsupported " + x.getMessage());
        }

        List<Map.Entry<String, Integer>> list = new ArrayList<>();
        list.add(e);
        list.add(pair("b", 2));
        list.add(new AbstractMap.SimpleEntry<>("c", 3));
        list.sort((x, y) -> y.getValue() - x.getValue());
        System.out.println(list + " " + total(list) + " " + list.contains(Map.entry("b", 2)));

        Map<String, Integer> map = new TreeMap<>();
        for (Map.Entry<String, Integer> x : list) {
            map.put(x.getKey(), x.getValue() * 10);
        }
        for (Map.Entry<String, Integer> x : map.entrySet()) {
            Map.Entry<String, Integer> c = new AbstractMap.SimpleEntry<>(x);
            c.setValue(0);
            System.out.println(c + " " + x);
        }

        Set<Map.Entry<String, Integer>> set = new HashSet<>();
        set.add(pair("k", 1));
        set.add(pair("k", 1));
        Object o = e;
        System.out.println(set.size() + " " + (o instanceof Map.Entry) + " " + String.valueOf(new AbstractMap.SimpleEntry<>(1, 2.5)));
        try {
            Map.Entry<String, Integer> missing = null;
            new AbstractMap.SimpleEntry<String, Integer>(missing);
        } catch (NullPointerException x) {
            System.out.println("npe");
        }
    }
}
