import java.io.*;
import java.util.*;
import java.util.concurrent.*;

/**
 * ChmEcho.java — java.util.concurrent.ConcurrentHashMap を繰り返す順を書き出す（tests/chm.test.js が、こちらのエンジンの順と比べる。ADR-023 段階 2・★10）
 *
 * 標準入力の 1 行が 1 件：「作り方 キーの種類 操作…」。作り方は d（new ConcurrentHashMap<>()）・c容量（new ConcurrentHashMap<>(容量)）・
 * m（キーを入れた HashMap から new ConcurrentHashMap<>(マップ)。操作はそのマップに入れる）。キーの種類は s（文字列）か i（整数）。
 * 操作はキー（put(キー, 0)）か -キー（remove）。最後に keySet() を [a, b] の形で 1 行に書く。
 */
public class ChmEcho {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        StringBuilder out = new StringBuilder();
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isEmpty()) continue;
            String[] p = line.split(" ");
            boolean ints = p[1].equals("i");
            Map<Object, Integer> m;
            if (p[0].equals("m")) {
                Map<Object, Integer> src = new HashMap<>();
                apply(src, p, ints);
                m = new ConcurrentHashMap<>(src);
            } else {
                m = p[0].equals("d") ? new ConcurrentHashMap<>() : new ConcurrentHashMap<>(Integer.parseInt(p[0].substring(1)));
                apply(m, p, ints);
            }
            out.append(m.keySet()).append('\n');
        }
        System.out.print(out);
    }

    static void apply(Map<Object, Integer> m, String[] p, boolean ints) {
        for (int i = 2; i < p.length; i++) {
            boolean rm = p[i].startsWith("-");
            String k = rm ? p[i].substring(1) : p[i];
            Object key = ints ? (Object) Integer.parseInt(k) : k;
            if (rm) m.remove(key); else m.put(key, 0);
        }
    }
}
