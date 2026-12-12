// ADR-023 段階 2：ConcurrentHashMap：プールの仕事から merge・null のキーと値は NullPointerException・容量を渡して作ったときの順
// 仕事は 1 つずつ終わりを待つ（同じ箱に入るキー（be・or）の並びは入れた順なので、並べて動かすと本物の順が実行ごとに変わる）
import java.util.*;
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) throws Exception {
        Map<String, Integer> counts = new ConcurrentHashMap<>();
        ExecutorService ex = Executors.newFixedThreadPool(3);
        String[] words = "to be or not to be that is the question to be".split(" ");
        for (String w : words) ex.submit(() -> counts.merge(w, 1, Integer::sum)).get();
        ex.shutdown();
        System.out.println(counts);
        System.out.println(counts instanceof ConcurrentHashMap);
        try { counts.put(null, 1); } catch (NullPointerException e) { System.out.println("NPE key"); }
        try { counts.put("x", null); } catch (NullPointerException e) { System.out.println("NPE value"); }
        ConcurrentHashMap<Integer, String> m = new ConcurrentHashMap<>(4);
        for (int i = 0; i < 20; i++) m.put(i * 13, "v" + i);
        System.out.println(m.keySet());
        System.out.println(m.getOrDefault(13, "none") + " " + m.containsKey(26) + " " + m.size());
    }
}
