import java.util.*;

public class Main {
    static class Account {
        int balance;
        Account(int b) { int checked = b; if (checked < 0) throw new IllegalArgumentException("negative"); balance = checked; }
    }

    static void f() { int x = 1; throw new IllegalStateException("x" + x); }

    static int g(int[] a) { int y = 2; return a[y]; }

    static int outer(int n) { int z = n * 2; return inner(z); }

    static int inner(int m) { int w = m + 1; if (w > 3) throw new RuntimeException("w" + w); return w; }

    static int parse(String s) { try { return Integer.parseInt(s); } catch (NumberFormatException e) { return -1; } }

    static int withFinally(int[] a) { int t = 0; try { t = a[5]; } finally { t = 9; } return t; }

    public static void main(String[] args) {
        try { f(); } catch (IllegalStateException e) { System.out.println(e.getMessage()); }
        try {
            g(new int[1]);
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println("oob");
        }
        System.out.println(outer(1));
        try {
            outer(5);
        } catch (RuntimeException e) {
            System.out.println(e.getMessage());
        }
        System.out.println(parse("12") + " " + parse("z"));
        try { new Account(-1); } catch (IllegalArgumentException e) { System.out.println("bad"); }
        Account ok = new Account(3);
        System.out.println(ok.balance);
        try {
            withFinally(new int[1]);
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println("finally ran");
        }
        List<Integer> xs = new ArrayList<>(List.of(1, 2));
        try { xs.get(5); } catch (IndexOutOfBoundsException e) { System.out.println("idx"); }
        int k = 3;
        System.out.println(k);
    }
}
