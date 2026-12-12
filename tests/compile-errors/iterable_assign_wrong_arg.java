import java.util.*;
public class Main {
  static class R implements Iterable<Integer> {
    public Iterator<Integer> iterator() { return List.of(1).iterator(); }
  }
  public static void main(String[] a) {
    Iterable<String> xs = new R();
  }
}
