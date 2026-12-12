public class Main {
  public static void main(String[] a) {
    Object o = 1;
    String s = switch (o) {
      case Integer i -> "i";
      case String t -> "s";
    };
  }
}
