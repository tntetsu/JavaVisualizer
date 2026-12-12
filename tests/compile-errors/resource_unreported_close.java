public class Main {
  static class R implements AutoCloseable {
    public void close() throws Exception { }
  }
  public static void main(String[] a) {
    try (R r = new R()) {
      System.out.println(1);
    }
  }
}
