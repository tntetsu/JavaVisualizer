import java.util.*;
public class Main {
  static int sum(int... xs) { int s = 0; for (int x : xs) s += x; return s; }
  static String join(String sep, Object... parts) { StringBuilder sb = new StringBuilder(); for (Object p : parts) { if (sb.length() > 0) sb.append(sep); sb.append(p); } return sb.toString() + "#" + parts.length; }
  static long total(long... xs) { long t = 0; for (long x : xs) t += x; return t; }
  static String which(int a, int b) { return "fixed"; }
  static String which(int... a) { return "varargs" + a.length; }
  static double avg(double first, double... rest) { double s = first; for (double r : rest) s += r; return s / (rest.length + 1); }
  static class Bag {
    List<String> items = new ArrayList<>();
    Bag(String... xs) { for (String x : xs) items.add(x); }
    void add(String... xs) { for (String x : xs) items.add(x); }
  }
  public static void main(String... args) {
    System.out.println(sum() + " " + sum(5) + " " + sum(1, 2, 3) + " " + sum(new int[]{4, 5}));
    System.out.println(join(",", 1, "a", 2.5, 'c') + " " + join("-") + " " + join("/", (Object[]) new String[]{"x", "y"}));
    System.out.println(total(1, 2, 3L) + " " + which(1, 2) + " " + which(1) + " " + which(1, 2, 3) + " " + avg(1) + " " + avg(1, 2, 3));
    Bag b = new Bag("p", "q");
    b.add();
    b.add("r", "s");
    System.out.println(b.items + " " + new Bag().items + " " + args.length);
  }
}
