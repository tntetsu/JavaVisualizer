import java.util.*;
public class Main {
  record Point(int x, int y) {
    Point { if (x < 0) throw new IllegalArgumentException("x < 0"); }
    int sum() { return x + y; }
    static Point origin() { return new Point(0, 0); }
  }
  record Named(String name, double w, List<Integer> xs) {}
  record Pair(String a, String b) {
    Pair(String a, String b) { this.a = a.toUpperCase(); this.b = b; }
    Pair(String a) { this(a, "?"); }
    public String a() { return "<" + a + ">"; }
    @Override public String toString() { return a + "&" + b; }
  }
  interface Shape { double area(); }
  record Sq(double s) implements Shape { public double area() { return s * s; } }
  record Clamp(int v) { Clamp { if (v > 10) v = 10; } }
  public static void main(String[] args) {
    Point p = new Point(1, 2);
    System.out.println(p + " " + p.x() + " " + p.y + " " + p.sum() + " " + p.equals(new Point(1, 2)) + " " + p.equals(new Point(2, 1)) + " " + p.hashCode() + " " + Point.origin());
    Named n = new Named("a", 1.5, List.of(1));
    System.out.println(n + " " + n.hashCode() + " " + n.equals(new Named("a", 1.5, List.of(1))) + " " + new Named(null, -0.0, null).hashCode());
    Pair q = new Pair("x");
    System.out.println(q + " " + q.a() + " " + q.b() + " " + q.equals(new Pair("x", "?")));
    Shape s = new Sq(3);
    System.out.println(s.area() + " " + s + " " + new Clamp(42) + " " + new Clamp(4).v());
    Set<Point> set = new HashSet<>(List.of(new Point(3, 4), new Point(1, 2), new Point(3, 4)));
    System.out.println(set.size() + " " + set.contains(new Point(1, 2)));
    List<Point> ps = new ArrayList<>(List.of(new Point(5, 1), new Point(2, 9)));
    ps.sort(Comparator.comparingInt(Point::x));
    System.out.println(ps);
    try { new Point(-1, 0); } catch (IllegalArgumentException e) { System.out.println(e); }
  }
}
