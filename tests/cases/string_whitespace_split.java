import java.util.*;
// 空白の扱い（isWhitespace・strip・trim・isBlank・split・Scanner）を本物と比べる（台帳 XR-069）
public class Main {
    static String show(String s) {
        return s.length() + "[" + s + "]";
    }
    static void sp(String s, String re) { System.out.println(re + " " + show(s) + " " + s.split(re).length + " " + Arrays.toString(s.split(re))); }
    static void sp(String s, String re, int n) { System.out.println(re + " " + n + " " + show(s) + " " + s.split(re, n).length + " " + Arrays.toString(s.split(re, n))); }
    public static void main(String[] args) {
        String ws = "";
        for (int[] r : new int[][] {{0, 34}, {0x85, 0x86}, {0xa0, 0xa1}, {0x1680, 0x1681}, {0x180e, 0x180f}, {0x2000, 0x2030}, {0x205f, 0x2060}, {0x3000, 0x3001}, {0xfeff, 0xff00}}) for (int c = r[0]; c < r[1]; c++) if (Character.isWhitespace((char) c)) ws += c + " ";
        System.out.println(ws);
        for (char c : new char[] {'\u00a0', '\u2007', '\u202f', '\u2009', '\u3000', '\ufeff', '\u0085', '\u001f', '\0', '\u180e', '\u2028'}) {
            String s = c + "x" + c;
            System.out.println((int) c + " " + show(s.strip()) + show(s.stripLeading()) + show(s.stripTrailing()) + show(s.trim()) + (c + "").isBlank() + " " + s.split("\\s").length + " " + s.split("\\S").length + " " + s.split("[\\s,]+").length);
        }
        sp("   ", "\\s"); sp(",,", ","); sp("", ","); sp(",a,,b,,", ","); sp("a", ","); sp("abc", ""); sp("a1b2c", "\\d"); sp("a1b2c", "(\\d)"); sp(" a b", " "); sp(" a  b ", "\\s+"); sp("", "");
        sp("a.b.c", "\\."); sp("a|b", "|"); sp("2024-01-02", "-", 2); sp(",a,,b,,", ",", -1); sp(",a,,b,,", ",", 0); sp("a,b", ",", 1); sp("", ",", -1); sp("abc", "", -1); sp("abc", "", 2); sp(",,", ",", 2);
        sp("aXbxc", "(?i)x"); sp("a  b", "\\h+"); sp("a\r\nb\nc", "\\R"); sp("a,b;c", "[,;]"); sp("a1", "(?=1)"); sp("aB", "(?=[A-Z])"); sp("ABc", "(?=[A-Z])"); sp("a b", "\\p{Space}"); sp("a.b", "[.]"); sp("a!b", "\\p{Punct}"); sp("ab12", "\\p{Alpha}+"); sp("a+b", "\\Q+\\E");
        Scanner sc = new Scanner("a\u00a0b \u3000c\u2009d\n");
        while (sc.hasNext()) System.out.println(show(sc.next()));
        System.out.println(new Scanner(" \u00a0 ").hasNext());
        try { System.out.println(Integer.parseInt(" 1")); } catch (NumberFormatException e) { System.out.println(e.getMessage()); }
        try { System.out.println(Double.parseDouble("\t1.5\n")); System.out.println(Double.parseDouble("\u00a01")); } catch (NumberFormatException e) { System.out.println(e.getMessage()); }
        System.out.println(Character.isWhitespace(0x3000) + " " + Character.isWhitespace(65));
    }
}
