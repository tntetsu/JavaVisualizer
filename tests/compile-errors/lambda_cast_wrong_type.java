import java.util.function.*;
public class Main {
    public static void main(String[] args) {
        Runnable r = (Supplier<String>) () -> "a";
        r.run();
    }
}
