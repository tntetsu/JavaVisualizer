import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class Main {
    static String kind(Map.Entry<String, Integer> e) { return "entry " + e.getKey(); }
    static String kind(AbstractMap.SimpleEntry<String, Integer> e) { return "simple " + e.getKey(); }
    static int total(List<AbstractMap.SimpleEntry<String, Integer>> es) {
        int t = 0;
        for (AbstractMap.SimpleEntry<String, Integer> e : es) t += e.getValue();
        return t;
    }

    public static void main(String[] args) {
        AbstractMap.SimpleEntry<String, Integer> a = new AbstractMap.SimpleEntry<>("a", 1);
        var b = new AbstractMap.SimpleImmutableEntry<>("b", 2);
        Map.Entry<String, Integer> c = a;
        Map.Entry<String, Integer> d = Map.entry("d", 4);
        System.out.println(kind(a) + ", " + kind(c) + ", " + kind(d) + ", " + kind(b));

        List<AbstractMap.SimpleEntry<String, Integer>> es = new ArrayList<>();
        es.add(a);
        es.add(new AbstractMap.SimpleEntry<>(b));
        es.get(1).setValue(20);
        System.out.println(es + " " + total(es));

        System.out.println((c instanceof AbstractMap.SimpleEntry) + " " + (d instanceof AbstractMap.SimpleEntry)
            + " " + (b instanceof Map.Entry) + " " + (c instanceof AbstractMap.SimpleImmutableEntry));
        AbstractMap.SimpleEntry<String, Integer> back = (AbstractMap.SimpleEntry<String, Integer>) c;
        back.setValue(7);
        System.out.println(a.getValue() + " " + (back == a) + " " + a.equals(d) + " " + b.getKey().length());
        System.out.println(a.getClass().getName() + " " + b.getClass().getName());

        Object o = b;
        try {
            AbstractMap.SimpleEntry<String, Integer> bad = (AbstractMap.SimpleEntry<String, Integer>) o;
            System.out.println(bad);
        } catch (ClassCastException ex) {
            System.out.println("cce");
        }
    }
}
