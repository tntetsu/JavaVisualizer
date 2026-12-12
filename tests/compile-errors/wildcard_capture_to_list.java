import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<? extends Number> a = List.of(1);
        List<Number> b = a;
    }
}
