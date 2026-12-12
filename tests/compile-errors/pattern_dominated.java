public class Main {
  public static void main(String[] a) {
    Object o = 1;
    String s = switch (o) {
      case Object x -> "o";
      case Integer i -> "i";
    };
  }
}
