import java.util.*;

public class Main {
    static double first(List<? extends Number> xs) {
        return xs.get(0) + 1;
    }

    public static void main(String[] args) {
        System.out.println(first(List.of(1)));
    }
}
