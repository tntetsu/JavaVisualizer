import java.util.*;
import java.util.function.*;

public class Main {
    interface Op { int f(int x); }
    public static void main(String[] args) {
        Op a = new Op() {
            public String f(int x) { return ""; }
        };
    }
}
