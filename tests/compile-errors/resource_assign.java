public class Main {
  static class R implements AutoCloseable {
    public void close() { }
  }
  public static void main(String[] a) {
    try (R r = new R()) {
      r = new R();
    }
  }
}
