import java.util.*;
import java.util.function.*;

public class Main {
    int inst;
    public static void main(String[] args) {
        Runnable r = new Runnable() {
            public void run() { inst = 1; }
        };
    }
}
