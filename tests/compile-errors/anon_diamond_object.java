import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        boolean b = new Predicate<>() {
            public boolean test(String x) { return true; }
        }.negate().test("a");
    }
}
