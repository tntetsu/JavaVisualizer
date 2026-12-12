public class Main {
  record P(int x, int y) {}
  public static void main(String[] a) {
    P p = new P(1, 2);
    p.x = 3;
  }
}
