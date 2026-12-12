public class Main {
  public static void main(String[] a) {
    Object o = 1;
    switch (o) {
      case Integer i -> System.out.println(i);
      default -> System.out.println(i);
    }
  }
}
