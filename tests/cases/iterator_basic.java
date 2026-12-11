import java.util.*;

public class Main {
    public static void main(String[] args) {
        // HashSet を Iterator でたどって、偶数を除く
        Set<Integer> set = new HashSet<>(List.of(5, 2, 8, 1, 4));
        Iterator<Integer> it = set.iterator();
        while (it.hasNext()) {
            int x = it.next();
            if (x % 2 == 0) it.remove();
        }
        System.out.println(set);

        // ArrayList
        List<String> words = new ArrayList<>(List.of("apple", "bee", "cat", "dog"));
        Iterator<String> wi = words.iterator();
        while (wi.hasNext()) {
            String w = wi.next();
            if (w.length() == 3) wi.remove();
        }
        System.out.println(words);

        // マップの keySet・entrySet・values
        Map<String, Integer> m = new TreeMap<>(Map.of("a", 1, "b", 2, "c", 3, "d", 4));
        Iterator<String> ki = m.keySet().iterator();
        while (ki.hasNext()) if (ki.next().equals("b")) ki.remove();
        Iterator<Map.Entry<String, Integer>> ei = m.entrySet().iterator();
        while (ei.hasNext()) {
            Map.Entry<String, Integer> e = ei.next();
            if (e.getValue() == 3) ei.remove();
        }
        Iterator<Integer> vi = m.values().iterator();
        vi.next();
        vi.remove();
        System.out.println(m);

        // LinkedHashSet・TreeSet
        Set<String> ls = new LinkedHashSet<>(List.of("z", "y", "x"));
        Iterator<String> li = ls.iterator();
        System.out.println(li.next() + li.next() + li.hasNext());
        TreeSet<Integer> ts = new TreeSet<>(List.of(3, 1, 2));
        var ti = ts.iterator();
        ti.next();
        ti.remove();
        System.out.println(ts + " " + ti.next());

        // remove を 2 回
        try {
            Iterator<Integer> r = new ArrayList<>(List.of(1, 2)).iterator();
            r.next();
            r.remove();
            r.remove();
        } catch (IllegalStateException e) {
            System.out.println("ISE " + e.getMessage());
        }
        // 終わりのあとの next
        try {
            Iterator<Integer> r = new HashSet<Integer>().iterator();
            r.next();
        } catch (NoSuchElementException e) {
            System.out.println("NSEE " + e.getMessage());
        }
        // List.of の remove
        try {
            Iterator<Integer> r = List.of(1).iterator();
            r.remove();
        } catch (UnsupportedOperationException e) {
            System.out.println("UOE " + e.getMessage());
        }
        // 外で変えたら
        try {
            Set<Integer> s2 = new HashSet<>(List.of(1, 2, 3));
            Iterator<Integer> r = s2.iterator();
            r.next();
            s2.add(10);
            r.next();
        } catch (ConcurrentModificationException e) {
            System.out.println("CME " + e.getMessage());
        }
        try {
            List<Integer> l2 = new ArrayList<>(List.of(1, 2, 3));
            Iterator<Integer> r = l2.iterator();
            r.next();
            l2.add(4);
            r.next();
        } catch (ConcurrentModificationException e) {
            System.out.println("CME " + e.getMessage());
        }
        Iterator<Integer> last = List.of(7).iterator();
        System.out.println(last.next() + " " + last.hasNext());
    }
}
