import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3));
        Collections.shuffle(xs, 42);
    }
}
