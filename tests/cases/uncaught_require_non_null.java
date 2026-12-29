// 捕まえない Objects.requireNonNull（ADR-030）
import java.util.Objects;
public class Main {
    static String none = null;
    public static void main(String[] args) {
        System.out.println("start");
        Objects.requireNonNull(none, "name is null");
        System.out.println("end");
    }
}
