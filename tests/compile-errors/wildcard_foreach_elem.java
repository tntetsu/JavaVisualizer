import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<? extends Number> xs = List.of(1);
        for (Integer i : xs) {
            System.out.println(i);
        }
    }
}
