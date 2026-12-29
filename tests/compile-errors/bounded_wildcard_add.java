import java.util.*; import java.util.function.*; import java.util.stream.*;
public class Main {
    static class Bag implements Iterable<String> { List<String> xs = new ArrayList<>(List.of("p", "q")); public Iterator<String> iterator() { return xs.iterator(); } }
    static <T extends List<? extends Number>> void f(T xs) { xs.add(1); }



    public static void main(String[] args) {

        f(new ArrayList<Integer>());
    }
}
