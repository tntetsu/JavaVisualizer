import java.util.*;
import java.util.function.*;

public class Main {
    void im() { }
    public static void main(String[] args) {
        Runnable r = new Runnable() {
            public void run() { im(); }
        };
    }
}
