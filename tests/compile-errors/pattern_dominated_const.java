public class Main {
  public static void main(String[] a) {
    Integer o = 1;
    String s = switch (o) {
      case Integer i -> "o";
      case 1 -> "i";
    };
  }
}
