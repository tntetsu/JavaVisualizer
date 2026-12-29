import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        Runnable r = new Runnable() {
            public void run() { }
            void extra() { }
        };
        r.extra();
    }
}
