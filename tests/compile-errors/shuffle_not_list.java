import java.util.*;

public class Main {
    public static void main(String[] args) {
        Set<Integer> s = new HashSet<>(Set.of(1, 2, 3));
        Collections.shuffle(s);
    }
}
