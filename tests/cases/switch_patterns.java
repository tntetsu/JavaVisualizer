import java.util.*;
public class Main {
  interface Shape {}
  record Circle(double r) implements Shape {}
  record Rect(double w, double h) implements Shape {}
  static class Sq implements Shape { int s = 2; }
  static double area(Shape s) {
    switch (s) {
      case Circle c when c.r() == 0:
        System.out.println("zero");
        return 0;
      case Circle c:
        return Math.PI * c.r() * c.r();
      case Rect r:
        return r.w() * r.h();
      default:
        return -1;
    }
  }
  static String desc(Object o) {
    return switch (o) {
      case null -> "null!";
      case String s when s.length() > 3 && s.startsWith("a") -> "long a-string " + s;
      case String s -> {
        String t = s.toUpperCase();
        yield "string " + t;
      }
      case Integer i when i > 100 -> "big";
      case Integer i -> "int " + (i + 1);
      case int[] arr -> "ints " + arr.length;
      case List<?> l -> "list " + l.size();
      case Shape sh -> "shape " + area(sh);
      default -> "other " + o;
    };
  }
  static int total(Object o) {
    return switch (o) {
      case Integer i -> i;
      case Object x -> -1;
    };
  }
  static String nd(Object o) {
    switch (o) {
      case Integer i -> { return "I" + i; }
      case null, default -> { return "nd"; }
    }
  }
  public static void main(String[] a) {
    Object[] xs = { null, "abcd", "xy", 500, 7, new int[3], List.of(1, 2), new Circle(1), new Circle(0), new Rect(2, 3), new Sq(), 2.5 };
    for (Object x : xs) System.out.println(desc(x));
    System.out.println(total(3) + " " + total("s"));
    System.out.println(nd(null) + nd(1) + nd("q"));
    Object o = "hi";
    switch (o) {
      case Integer i: System.out.println("int"); break;
      case String s: System.out.println("str " + s); break;
      default: System.out.println("dflt");
    }
    // 型パターンの switch の null は NullPointerException（メッセージなし）。本物は JDK の中（Objects.requireNonNull）で投げるので、
    // 1 行に書くと JDI の止まる所が変わる。catch の中を別の行に書く
    try {
      desc2(null);
    } catch (NullPointerException e) {
      System.out.println("NPE " + e.getMessage());
    }
  }
  static String desc2(Object o) {
    return switch (o) { case String s -> s; default -> "d"; };
  }
}
