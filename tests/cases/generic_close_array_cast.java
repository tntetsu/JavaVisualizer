import java.util.*;
// 正しいのにエラーになっていた書き方（>>・名前の後ろの []・配列の共変・ラッパー型のキャスト・Long のメソッド。台帳 XR-069）
public class Main {
    static class A { int v; A(int v) { this.v = v; } }
    static class B extends A { B(int v) { super(v); } }
    static <T> T pick(T x, Map<String, List<Integer>>m) { return x; }
    static String join(Object[] xs, String sep) { String s = ""; for (Object x : xs) s += x + sep; return s; }
    static int sum(int board[][], int... more) { int t = 0; for (int row[] : board) for (int x : row) t += x; return t + more.length; }
    static int cells(int[] grid[]) { return grid.length * grid[0].length; }
    static int total(Number[] ns) { int t = 0; for (Number n : ns) t += n.intValue(); return t; }
    static int sumA(A[] as) { int t = 0; for (A a : as) t += a.v; return t; }
    static String which(Object[] o) { return "Object[]"; }
    static String which(String[] o) { return "String[]"; }
    static int count(Object... xs) { return xs.length; }
    public static void main(String args[]) {
        Map<String, List<Integer>> m = new HashMap<String, List<Integer>>();
        m.put("a", new ArrayList<Integer>(List.of(1, 2)));
        List<Map<String, List<Integer>>> deep = new ArrayList<Map<String, List<Integer>>>();
        deep.add(m);
        Map<String,Map<String,List<String>>>x3=new TreeMap<String,Map<String,List<String>>>();
        System.out.println(m + " " + deep + x3 + pick(3, new HashMap<String, List<Integer>>()));
        Object cast = (Map<String, List<Integer>>) m;
        int LO = 1, B = 64, C = 3; boolean q = LO < B && C < B >> 2; System.out.println(q + " " + (B>>2) + " " + (B>>>1) + " " + (LO < B>>1) + (cast == m));
        Integer[] is = {3, 1, 2};
        System.out.println(join(is, ",") + join(new String[] {"x", "y"}, "/") + total(is) + " " + sumA(new B[] {new B(4), new B(5)}));
        System.out.println(sum(new int[][] {{1, 2}, {3}}, 7, 8) + " " + cells(new int[2][3]) + " " + which(is) + which(new String[0]) + count(is) + count((Object) is) + count(new int[4]));
        Object[] os = is; os[0] = 9; System.out.println(is[0] + " " + (os instanceof Integer[]) + (os instanceof String[]) + (os instanceof Number[]) + ((Object) new int[1] instanceof int[]));
        try { os[1] = "s"; } catch (ArrayStoreException e) { System.out.println(e.getMessage()); }
        Object[] ga = new int[2][3]; System.out.println(ga.length);
        try { ga[0] = new long[1]; } catch (ArrayStoreException e) { System.out.println(e.getMessage()); }
        try { String[] ss = (String[]) os; } catch (ClassCastException e) { System.out.println("CCE"); }
        Integer i = 7; Character ch = 'a'; Long lo = 5L; Double dd = 2.5; Object o = i; Number n = i;
        System.out.println((double) i / 2 + " " + (long) i + (int) i + " " + (int) ch + " " + (double) lo + (double) dd + (int) o + (int) n + (Integer) 5 + (Object) 6 + (Number) 7);
        List<Integer> li = List.of(3, 4); double avg = (double) li.get(0) / li.size(); System.out.println(avg);
        try { double d = (double) o; System.out.println(d); } catch (ClassCastException e) { System.out.println("CCE2"); }
        try { Integer z = null; double d = (double) z; } catch (NullPointerException e) { System.out.println("NPE"); }
        try { Object z = null; int d = (int) z; } catch (NullPointerException e) { System.out.println("NPE2"); }
        Long a = Long.valueOf("13"); long b2 = Long.parseLong("-9000000000"); Long c2 = Long.valueOf(7);
        System.out.println(a + b2 + c2 + " " + a.equals(13L) + " " + Long.toString(255L) + Long.toHexString(-1L) + " " + Long.toBinaryString(5L) + Long.compare(1L, 2L) + Long.sum(1, 2L) + Long.max(3L, 4L) + Long.min(3L, 4L) + " " + Long.toString(255, 16) + Long.parseLong("ff", 16));
        for (String t : new String[] {"9223372036854775808", "12L", "", "1.5"}) try { System.out.println(Long.valueOf(t)); } catch (NumberFormatException e) { System.out.println(e.getMessage()); }
        try { Long.parseLong(null); } catch (NumberFormatException e) { System.out.println(e.getMessage()); }
        System.out.println(Double.valueOf("1.5") + 1 + " " + Double.valueOf(3) + Integer.valueOf("12") + Integer.valueOf('a') + Character.toString('q') + Character.valueOf('z') + Integer.valueOf("11", 2));
    }
}
