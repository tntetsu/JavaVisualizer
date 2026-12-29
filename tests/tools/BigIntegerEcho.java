import java.io.*;
import java.math.BigInteger;
import java.util.*;

/**
 * BigIntegerEcho.java — java.math.BigInteger の計算の結果を書き出す（tests/bigint.test.js が、こちらのエンジンと比べる。ADR-037）
 *
 * 標準入力の 1 行が 1 件：「メソッド 値 引数…」。値と BigInteger の引数は 10 進、int の引数もそのまま。例外は「!クラス: 文面」と書く。
 */
public class BigIntegerEcho {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        StringBuilder out = new StringBuilder();
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isEmpty()) continue;
            String[] p = line.split("\\|", -1);
            try {
                out.append(run(p));
            } catch (RuntimeException e) {
                out.append("!").append(e.getClass().getSimpleName()).append(": ").append(e.getMessage());
            }
            out.append('\n');
        }
        System.out.print(out);
    }

    static String run(String[] p) {
        if (p[0].equals("parse")) return String.valueOf(new BigInteger(p[1], Integer.parseInt(p[2])));
        if (p[0].equals("format")) return String.format(p[1], new BigInteger(p[2]));
        BigInteger a = new BigInteger(p[1]);
        for (java.lang.reflect.Method m : BigInteger.class.getMethods()) {
            if (!m.getName().equals(p[0]) || m.getParameterCount() != p.length - 2) continue;
            Object[] xs = new Object[p.length - 2];
            Class<?>[] ts = m.getParameterTypes();
            for (int i = 0; i < xs.length; i++) xs[i] = ts[i] == int.class ? (Object) Integer.parseInt(p[i + 2]) : new BigInteger(p[i + 2]);
            try {
                Object r = m.invoke(a, xs);
                return r instanceof Object[] rs ? Arrays.toString(rs) : String.valueOf(r);
            } catch (java.lang.reflect.InvocationTargetException e) {
                throw (RuntimeException) e.getCause();
            } catch (IllegalAccessException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new IllegalArgumentException(p[0]);
    }
}
