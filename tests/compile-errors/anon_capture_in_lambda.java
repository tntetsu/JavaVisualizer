import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        int n = 0;
        n++;
        Runnable r = () -> {
            Object o = new Object() { int k = n; };
        };
    }
}
