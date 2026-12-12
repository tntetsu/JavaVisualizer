public class Main {
  record P(int x) {
    P { this.x = x * 2; }
  }
  public static void main(String[] a) {
    System.out.println(new P(1));
  }
}
