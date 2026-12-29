import java.util.*;
import java.util.function.*;

public class Main {
    public static void main(String[] args) {
        Runnable r = new Missing() {
            public void run() { }
        };
    }
}
