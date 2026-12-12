import java.util.*;
public class Main {
  static class Range implements Iterable<Integer> {
    final int lo, hi;
    Range(int lo, int hi) { this.lo = lo; this.hi = hi; }
    public Iterator<Integer> iterator() {
      return new RangeIterator(lo, hi);
    }
  }
  static class RangeIterator implements Iterator<Integer> {
    int cur;
    final int hi;
    RangeIterator(int lo, int hi) { this.cur = lo; this.hi = hi; }
    public boolean hasNext() {
      return cur < hi;
    }
    public Integer next() {
      if (cur >= hi) throw new NoSuchElementException();
      return cur++;
    }
  }
  public static void main(String[] args) {
    int sum = 0;
    for (int x : new Range(1, 4)) {
      sum += x;
    }
    System.out.println(sum);
    Iterator<Integer> it = new Range(0, 2).iterator();
    while (it.hasNext()) System.out.println(it.next());
    new Range(5, 7).forEach(x -> System.out.println(x));
    try { it.remove(); } catch (UnsupportedOperationException e) { System.out.println(e); }
  }
}
