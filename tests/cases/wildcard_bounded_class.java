import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

// 境界のある型パラメータのクラスへのワイルドカード（V<?>）と、Function を継いだ自作のインターフェース（台帳 XR-082）
public class Main {
    static class V<T extends Number> {
        T x;
        V(T x) { this.x = x; }
        T get() { return x; }
    }

    static double any(V<?> v) { return v.x.doubleValue(); }
    static double upper(V<? extends Number> v) { return v.get().doubleValue(); }
    static int object(V<? extends Object> v) { return v.get().intValue(); }
    static String lower(V<? super Integer> v) { return String.valueOf(v.get()); }

    interface R<F> extends Function<R<F>, F> { }
    interface Inc extends Function<Integer, Integer> { }
    interface Twice<A> extends Function<A, A> {
        default A twice(A x) { return apply(apply(x)); }
    }

    static int use(Function<Integer, Integer> f) { return f.apply(1); }

    public static void main(String[] args) {
        System.out.println(any(new V<Integer>(3)) + " " + upper(new V<Double>(2.5)) + " " + object(new V<Integer>(7)) + " " + lower(new V<Number>(2)));
        V<?> v = new V<Integer>(4);
        Number n = v.get();
        List<V<?>> list = new ArrayList<>();
        list.add(v);
        System.out.println(n + " " + list.size());

        R<Integer> r = w -> 3;
        System.out.println(r.apply(r));
        Inc inc = x -> x + 1;
        System.out.println(inc.apply(2) + " " + use(inc));
        Twice<String> t = s -> s + "!";
        System.out.println(t.twice("a"));
        Function<Integer, Integer> k = inc.andThen(x -> x * 2);
        System.out.println(k.apply(1));
    }
}
