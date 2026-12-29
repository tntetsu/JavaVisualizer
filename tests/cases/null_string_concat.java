// 文字列の変数が null でも、+ は連結になる（null1）
public class Main {
    static String f;
    public static void main(String[] args) {
        String s = null;
        System.out.println(s + 1);
        System.out.println(1 + s);
        System.out.println(s + s);
        System.out.println(s + null);
        System.out.println(f + 'c' + true);
        Object o = null;
        System.out.println(o + s);
        Integer i = null;
        System.out.println(i + s);
        s += 1;
        System.out.println(s);
        f += f;
        System.out.println(f);
        String[] a = new String[1];
        a[0] += 2;
        System.out.println(a[0]);
    }
}
