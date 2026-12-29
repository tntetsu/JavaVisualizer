import java.util.*;
public class Main {
    public static void main(String[] args) {
        int k = 1;
        k++;
        List<Integer> xs = new ArrayList<>() {{ add(k); }};
        System.out.println(xs);
    }
}
