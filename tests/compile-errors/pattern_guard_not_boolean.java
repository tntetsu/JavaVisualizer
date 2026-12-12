public class Main {
  public static void main(String[] a) {
    Object o = 1;
    String s = switch (o) {
      case Integer i when i + 1 -> "s";
      default -> "d";
    };
  }
}
