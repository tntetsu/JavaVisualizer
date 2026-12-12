import java.util.*;
import java.io.*;
public class Main {
  static class Res implements AutoCloseable {
    String n; Res(String n) { this.n = n; System.out.println("open " + n); }
    public void close() { System.out.println("close " + n); if (n.startsWith("x")) throw new IllegalStateException("close " + n); }
  }
  static class F implements Closeable {
    public void close() throws IOException { System.out.println("F close"); throw new IOException("io"); }
  }
  static int ret() {
    try (Res r = new Res("r")) { return 5; } finally { System.out.println("fin"); }
  }
  public static void main(String[] a) throws Exception {
    try (Res r1 = new Res("a"); Res r2 = new Res("b")) {
      System.out.println("body " + r1.n + r2.n);
    }
    try (Res r1 = new Res("a"); Res r2 = new Res("x2")) {
      System.out.println("body");
      throw new RuntimeException("body");
    } catch (RuntimeException e) {
      System.out.println(e.getMessage() + " " + e.getSuppressed().length + " " + e.getSuppressed()[0].getMessage());
    } finally { System.out.println("finally"); }
    try (Res r1 = new Res("x1"); Res r2 = new Res("x2")) {
      System.out.println("body2");
    } catch (IllegalStateException e) {
      System.out.println(e.getMessage() + " " + Arrays.toString(e.getSuppressed()));
    }
    System.out.println(ret());
    Res shared = new Res("s");
    try (shared) { System.out.println("use"); }
    try (Res n = null) { System.out.println("null ok"); }
    try (var f = new F()) { System.out.println("f"); } catch (IOException e) { System.out.println("caught " + e); }
    try (Scanner sc = new Scanner(System.in)) { System.out.println(sc.nextInt() + sc.nextInt()); }
    try (Res r = new Res("y"); Res q = new Res(r.n + "z")) { int[] z = new int[1]; z[2] = 1; }
    catch (ArrayIndexOutOfBoundsException e) { System.out.println(e.getMessage()); }
    Exception e = new Exception("m"); e.addSuppressed(new RuntimeException("s1"));
    System.out.println(e.getSuppressed()[0]);
    try (Res r = new Res("deep")) { thrower(); } catch (RuntimeException ex) { System.out.println("deep " + ex.getMessage()); }
  }
  static void thrower() {
    int x = 1;
    throw new RuntimeException("t" + x);
  }
}
