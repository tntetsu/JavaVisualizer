import java.util.*;
import java.util.function.*;

public class Main {
    interface Op { int f(int x); }
    public static void main(String[] args) {
        Op a = new Op(3) {
            public int f(int x) { return 1; }
        };
    }
}
