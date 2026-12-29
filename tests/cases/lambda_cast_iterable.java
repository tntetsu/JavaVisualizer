// ラムダ式・メソッド参照のキャストと、Iterable に入れたラムダ式（ADR-031）
import java.util.*;
import java.util.function.*;
public class Main {
    interface Greeter { String greet(String n); }
    static void run(Object o) { ((Runnable) o).run(); }
    public static void main(String[] args) {
        Runnable r = (Runnable) () -> System.out.println("cast");
        r.run();
        Object o = (Runnable) () -> System.out.println("obj");
        ((Runnable) o).run();
        run((Runnable) () -> System.out.println("arg"));
        System.out.println(((Function<Integer, Integer>) x -> x + 1).apply(4));
        System.out.println(((Greeter) n -> "hi " + n).greet("Bo"));
        Object g = (Greeter) String::trim;
        System.out.println(((Greeter) g).greet(" z "));
        System.out.println((o instanceof Runnable) + " " + (o instanceof Greeter) + " " + (g instanceof Greeter));
        Comparator<String> c = (Comparator<String>) (a, b) -> b.compareTo(a);
        List<String> xs = new ArrayList<>(List.of("a", "c", "b"));
        xs.sort(c);
        System.out.println(xs);
        Iterable<Integer> it = () -> List.of(1, 2, 3).iterator();
        int sum = 0;
        for (int v : it) {
            sum += v;
        }
        System.out.println(sum);
        it.forEach(v -> System.out.print(v + " "));
        System.out.println();
        Iterable<String> ys = xs::iterator;
        for (String y : ys) {
            System.out.print(y);
        }
        System.out.println(ys.iterator().next());
        try {
            Greeter bad = (Greeter) o;
        } catch (ClassCastException e) {
            System.out.println("CCE");
        }
    }
}
