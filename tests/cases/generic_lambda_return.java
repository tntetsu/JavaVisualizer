import java.util.*;
import java.util.function.*;

/** 総称メソッドの戻り値の型を、渡したラムダ式の本体から決める：代入先の型がない所（var・引数・受け手。ADR-015・ADR-032） */
public class Main {
    static class Box<T> {
        T value;
        Box(T value) {
            this.value = value;
        }
        <R> Box<R> map(Function<T, R> f) {
            return new Box<>(f.apply(value));
        }
    }

    static <A, R> R applyTo(A a, Function<A, R> f) {
        return f.apply(a);
    }

    public static void main(String[] args) {
        Box<String> b = new Box<>("abc");
        var len = b.map(t -> t.length());
        int twice = len.value * 2;
        System.out.println(twice);
        System.out.println(b.map(t -> t + "!").map(t -> t.length()).value + 1);
        System.out.println(applyTo("xy", s -> s.length()) + 1);
        System.out.println(applyTo("xy", String::toUpperCase).length());
        var half = applyTo(5, n -> n / 2.0);
        System.out.println(half);
    }
}
