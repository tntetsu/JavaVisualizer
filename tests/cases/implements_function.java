import java.util.*;
import java.util.function.*;

// 名前のあるクラスも java.util.function のインターフェースを実装できる。継いだ総称クラスのフィールドの型（ADR-028）
public class Main {
    static class Twice implements Function<Integer, Integer> {
        int calls;
        public Integer apply(Integer x) { calls++; return x * 2; }
    }
    static class Longer implements Predicate<String> {
        final int n;
        Longer(int n) { this.n = n; }
        public boolean test(String s) { return s.length() > n; }
    }
    static class ByLen implements Comparator<String> {
        public int compare(String a, String b) { return a.length() - b.length(); }
    }
    static class Rev<T extends Comparable<T>> implements Comparator<T> {
        public int compare(T a, T b) { return b.compareTo(a); }
    }
    static class Cell<T> {
        T v;
        Cell(T v) { this.v = v; }
        T get() { return v; }
        int size() { try { return this.v.toString().length(); } catch (NullPointerException e) { System.out.println(e.getMessage()); return -1; } }
    }
    static class Word extends Cell<String> {
        Word(String s) { super(s); }
        int len() { return v.length() + super.get().length() + super.v.length(); }
    }
    public static void main(String[] args) {
        Twice tw = new Twice();
        System.out.println(tw.andThen(tw).apply(5) + " " + tw.calls);
        List<String> w = new ArrayList<>(List.of("ccc", "a", "bb", "dddd"));
        Longer two = new Longer(2);
        System.out.println(w.stream().filter(two).toList() + " " + w.stream().filter(two.negate()).toList());
        TreeSet<String> ts = new TreeSet<>(new ByLen());
        ts.addAll(w);
        ts.add("zz");
        System.out.println(ts);
        w.sort(new Rev<String>());
        System.out.println(w);
        w.sort(new Rev<String>().reversed());
        System.out.println(w);
        System.out.println(new Word("abc").len() + new Word("de").v.length() + " " + new Word(null).size());
    }
}
