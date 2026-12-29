import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        Runnable r = new Runnable() {
            int n = 1;
            public void run() { String n = 2; }
        };
    }
}
