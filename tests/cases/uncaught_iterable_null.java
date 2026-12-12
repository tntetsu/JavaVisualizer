import java.util.*;
public class Main {
  static class Holes implements Iterable<Integer> {
    public Iterator<Integer> iterator() {
      List<Integer> xs = new ArrayList<>();
      xs.add(1);
      xs.add(null);
      return xs.iterator();
    }
  }
  public static void main(String[] args) {
    for (int x : new Holes()) {
      System.out.println(x);
    }
  }
}
