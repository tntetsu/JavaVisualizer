public class Main {
  static class R {
    int n;
  }
  public static void main(String[] a) {
    for (int x : new R()) {
      System.out.println(x);
    }
  }
}
