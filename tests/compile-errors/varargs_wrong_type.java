public class Main {
  static int sum(int... xs) { return xs.length; }
  public static void main(String[] a) {
    System.out.println(sum(1, "two", 3));
  }
}
