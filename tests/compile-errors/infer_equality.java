import java.util.*; import java.util.function.*;
public class Main {
    static <T extends Comparable<T>> Comparator<T> rev() { return (a, b) -> b.compareTo(a); }
    static <T> List<T> empty() { return new ArrayList<>(); }
    static <T> List<T> mk(T a) { return new ArrayList<>(List.of(a)); }
    static <T> List<T> copy(List<T> a) { return new ArrayList<>(a); }
    static <T extends Comparable<T>> T least() { return null; }
    static <T> T nothing() { return null; }
    static <T> ArrayList<T> al() { return new ArrayList<>(); }
    static void take(List<String> xs) { }
    public static void main(String[] args) {
        List<Integer> z = List.of(1); List<Number> o = copy(z); System.out.println(o);
    }
}
