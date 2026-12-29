import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        int n = 0;
        n++;
        Runnable r = new Runnable() {
            public void run() { System.out.println(n); }
        };
    }
}
