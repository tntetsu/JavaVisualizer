// java.util.Objects（ADR-030）
import java.util.*;
import java.util.stream.*;
public class Main {
    static class Point {
        int x;
        String name;
        Point(int x, String name) {
            this.x = x;
            this.name = Objects.requireNonNull(name, "name");
        }
        @Override
        public boolean equals(Object o) {
            if (!(o instanceof Point)) return false;
            Point p = (Point) o;
            return x == p.x && Objects.equals(name, p.name);
        }
        @Override
        public int hashCode() {
            return Objects.hash(x, name);
        }
    }
    static String message() { return "made"; }
    static String none = null;
    public static void main(String[] args) {
        Point p = new Point(1, "a");
        System.out.println(p.hashCode() + " " + p.equals(new Point(1, "a")) + " " + p.equals(new Point(1, "b")));
        System.out.println(Objects.hash() + " " + Objects.hash(1) + " " + Objects.hash(1, "a", null, 2.5, true, 'c', 3L));
        System.out.println(Objects.hash((Object[]) new String[]{"a", "b"}) + " " + Objects.hash((Object) null) + " " + Objects.hash(none));
        System.out.println(Objects.hash(p, List.of(1, 2)) + " " + Objects.hashCode(null) + " " + Objects.hashCode(p));
        System.out.println(Objects.equals(null, null) + " " + Objects.equals(none, "a") + " " + Objects.equals("a", none) + " " + Objects.equals(1, 1L));
        System.out.println(Objects.toString(null) + " " + Objects.toString(none, "d") + " " + Objects.toString(5, "d"));
        System.out.println(Objects.isNull(none) + " " + Objects.nonNull(p) + " " + Objects.requireNonNullElse(none, "else"));
        Set<Point> set = new HashSet<>();
        set.add(p);
        System.out.println(set.contains(new Point(1, "a")));
        List<String> xs = new ArrayList<>();
        xs.add("q");
        xs.add(null);
        System.out.println(xs.stream().filter(Objects::nonNull).collect(Collectors.toList()));
        System.out.println(xs.stream().filter(Objects::isNull).count());
        int n = Objects.requireNonNull(Integer.valueOf(4)) + 1;
        System.out.println(n);
        try {
            new Point(2, null);
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
        try {
            Objects.requireNonNull(none, () -> message() + "!");
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
        try {
            Objects.requireNonNullElse(none, null);
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
    }
}
