public class Main {
  static class It implements Iterator<Integer> {
    public boolean hasNext() { return false; }
    public Integer next() { return 1; }
  }
  public static void main(String[] a) {
    System.out.println(1);
  }
}
