import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3));
        Random rnd = null;
        Collections.shuffle(xs, rnd);
        System.out.println(xs);
    }
}
