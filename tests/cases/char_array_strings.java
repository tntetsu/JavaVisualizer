import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

// char の配列から文字列を作る・int の引数に char を渡す（台帳 XR-082）
public class Main {
    public static void main(String[] args) {
        char[] t = {'a', 'b', 'c'};
        String s = new String(t);
        System.out.println(s + " " + s.length() + " " + s.equals("abc") + " " + (s == "abc"));
        System.out.println(new String(t, 1, 2) + " " + String.valueOf(t) + " " + String.valueOf(t, 0, 2));
        System.out.println(new String(new char[0]).isEmpty());

        StringBuilder b = new StringBuilder();
        b.append(t);
        b.append('d');
        b.append(t, 1, 1);
        b.insert(0, t);
        System.out.println(b + " " + b.length());
        System.out.println(new StringBuilder('Z').length());

        char z = 'Z';
        System.out.println(Integer.toHexString('Z') + " " + Integer.toBinaryString('Z') + " " + Integer.toString(z) + " " + Integer.toString(z, 16));
        System.out.println(Integer.compare(z, 3) + " " + Integer.sum(z, 3) + " " + Integer.max(z, 3) + " " + Integer.min(z, 300));
        System.out.println(Long.toHexString(z) + " " + Math.abs(z) + " " + Integer.valueOf(z));

        System.out.println(Character.isLetter(90) + " " + Character.isDigit(48) + " " + Character.isUpperCase(90) + " " + Character.isLowerCase(90)
            + " " + Character.isLetterOrDigit(48) + " " + Character.getNumericValue(55));
        int up = Character.toUpperCase(97);
        char low = Character.toLowerCase(z);
        System.out.println(up + " " + low + " " + (char) Character.toLowerCase(90));

        char one = 1;
        System.out.println("abc".substring(one) + " " + "abc".charAt(one) + " " + "ab".repeat(one) + " " + "abcabc".indexOf("c", one));
        List<Integer> list = new ArrayList<>(List.of(5, 6, 7));
        System.out.println(list.get(one));
        list.remove(one);
        list.add(one, 9);
        list.set(one, 8);
        System.out.println(list);
        StringBuilder c = new StringBuilder("wxyz");
        c.deleteCharAt(one);
        c.setCharAt(one, z);
        c.insert(one, "-");
        System.out.println(c + " " + c.charAt(one));

        double[] d = new double[2];
        Arrays.fill(d, 3);
        long[] g = new long[2];
        Arrays.fill(g, z);
        int[] h = new int[3];
        Arrays.fill(h, 0, 2, 'a');
        System.out.println(Arrays.toString(d) + " " + Arrays.toString(g) + " " + Arrays.toString(h));

        try {
            System.out.println(new String(t, 2, 5));
        } catch (StringIndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
        try {
            b.append(t, 2, 5);
        } catch (IndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
        try {
            new StringBuilder().insert(4, t);
        } catch (StringIndexOutOfBoundsException e) {
            System.out.println(e.getMessage());
        }
    }
}
