import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<? super Integer> xs = new ArrayList<Number>();
        Integer v = xs.get(0);
    }
}
