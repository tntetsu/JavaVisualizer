public class Main {
  record P(int x) {
    int extra = 0;
  }
  public static void main(String[] a) {
    System.out.println(new P(1));
  }
}
