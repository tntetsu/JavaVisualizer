import java.io.*;
import java.util.*;

/**
 * RandomEcho.java — java.util.Random の値の列を書き出す（tests/random.test.js が、こちらのエンジンの列と比べる。ADR-022）
 *
 * 標準入力の 1 行が 1 件：「種 メソッド 引数…」。新しい Random(種) で、そのメソッドを 16 回呼び、値を空白で区切って 1 行に書く。
 * メソッド：nextInt・nextInt1（上限）・nextInt2（下限 上限）・nextLong・nextDouble・nextBoolean・nextGaussian・shuffle（要素の数）
 */
public class RandomEcho {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        StringBuilder out = new StringBuilder();
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isEmpty()) continue;
            String[] p = line.split(" ");
            Random r = new Random(Long.parseLong(p[0]));
            List<String> vs = new ArrayList<>();
            for (int i = 0; i < 16; i++) {
                switch (p[1]) {
                    case "nextInt" -> vs.add(String.valueOf(r.nextInt()));
                    case "nextInt1" -> vs.add(String.valueOf(r.nextInt(Integer.parseInt(p[2]))));
                    case "nextInt2" -> vs.add(String.valueOf(r.nextInt(Integer.parseInt(p[2]), Integer.parseInt(p[3]))));
                    case "nextLong" -> vs.add(String.valueOf(r.nextLong()));
                    case "nextDouble" -> vs.add(String.valueOf(r.nextDouble()));
                    case "nextBoolean" -> vs.add(String.valueOf(r.nextBoolean()));
                    case "nextGaussian" -> vs.add(String.valueOf(r.nextGaussian()));
                    case "shuffle" -> {
                        List<Integer> xs = new ArrayList<>();
                        for (int k = 0; k < Integer.parseInt(p[2]); k++) xs.add(k);
                        Collections.shuffle(xs, r);
                        vs.add(xs.toString().replace(" ", ""));
                    }
                    default -> throw new IllegalArgumentException(p[1]);
                }
            }
            out.append(String.join(" ", vs)).append('\n');
        }
        System.out.print(out);
    }
}
