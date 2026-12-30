import java.util.*;

public class Main {
    static int twice(final int x) { final int y = x * 2; return y; }

    public static void main(String[] args) {
        int t = 0;
        for (final int n : List.of(1, 2)) { final int m = n * 2; t += m; }
        for (final String s : new String[] { "p" }) System.out.println(s + t);
        try { throw new RuntimeException("r"); } catch (final RuntimeException ex) { System.out.println(ex.getMessage()); }
        // 別のブロックの同じ名前の変数は、別の変数
        { final int x = 1; System.out.println(x); }
        { int x; x = 2; x++; System.out.println(x); }
        for (int i = 0; i < 2; i++) { final int y = i; System.out.println(y); }
        int y = 5; y++;
        String s = "a"; s += "b";
        int n = twice(y); n -= 1;
        System.out.println(y + " " + s + " " + n);
    }
}
