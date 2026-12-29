import java.util.*;
import java.util.function.*;

public class Main {
    static abstract class Base {
        Base(int n) { }
        abstract void g();
    }
    public static void main(String[] args) {
        Base b = new Base() {
            void g() { }
        };
    }
}
