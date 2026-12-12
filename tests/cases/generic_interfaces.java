import java.util.*;

public class Main {
    interface Box<T> {
        T get();

        default boolean isEmpty() {
            return get() == null;
        }
    }

    interface Transformer<A, B> {
        B apply(A a);
    }

    static class IntBox implements Box<Integer> {
        int v;

        IntBox(int v) {
            this.v = v;
        }

        public Integer get() {
            return v;
        }
    }

    static class Holder<T> implements Box<T> {
        T x;

        Holder(T x) {
            this.x = x;
        }

        public T get() {
            return x;
        }
    }

    static class Len implements Transformer<String, Integer> {
        public Integer apply(String s) {
            return s.length();
        }
    }

    static <A, B> List<B> mapAll(List<A> xs, Transformer<A, B> f) {
        List<B> out = new ArrayList<>();
        for (A a : xs) {
            out.add(f.apply(a));
        }
        return out;
    }

    public static void main(String[] args) {
        Box<Integer> b = new IntBox(3);
        int n = b.get() + 1;
        Box<String> h = new Holder<>("hi");
        Box<String> none = new Holder<>(null);
        System.out.println(n + " " + h.get().length() + " " + h.isEmpty() + " " + none.isEmpty());
        Transformer<String, Integer> len = s -> s.length();
        System.out.println(len.apply("abc"));
        System.out.println(mapAll(List.of("a", "bb"), len));
        System.out.println(mapAll(List.of("xyz"), new Len()));
        Box<String> lam = () -> "x";
        System.out.println(lam.get() + lam.isEmpty());
    }
}
