// ADR-023 段階 2：ExecutorService はインターフェースなので new できない
import java.util.concurrent.*;
public class Main {
    public static void main(String[] args) {
        ExecutorService ex = new ExecutorService();
    }
}
