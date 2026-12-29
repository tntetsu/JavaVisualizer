import java.util.*;
public class Main {
    public static void main(String[] args) {
        List<Integer> xs = List.of(1, 2);
        Iterable<Integer> it = () -> xs;
        for (int x : it) System.out.println(x);
    }
}
