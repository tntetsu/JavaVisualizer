import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> l = new ArrayList<>(List.of(1, 2));
        boolean ch = l.addAll(1, List.of(7, 8));
        System.out.println(l + " " + ch);
        l.addAll(0, l);
        System.out.println(l);
        System.out.println(l.addAll(6, new ArrayList<Integer>()));
        Set<Integer> s = new TreeSet<>(List.of(5, 4));
        l.addAll(l.size(), s);
        System.out.println(l);
        try {
            l.addAll(20, List.of(1));
        } catch (IndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
    }
}
