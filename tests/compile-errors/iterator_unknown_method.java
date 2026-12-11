import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> xs = new ArrayList<>(List.of(1, 2));
        Iterator<Integer> it = xs.iterator();
        it.next();
        it.reset();
    }
}
