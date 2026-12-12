public class Main {
  public static void main(String[] a) {
    try (String s = "a") {
      System.out.println(s);
    }
  }
}
