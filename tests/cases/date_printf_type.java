import java.time.*;
import java.util.*;

// 日付・時刻を %d で書こうとしたときの例外（ADR-038）
public class Main {
    static void show(Object v) {
        try {
            System.out.printf("%d%n", v);
        } catch (IllegalFormatConversionException e) {
            System.out.println(e.getMessage());
        }
    }

    public static void main(String[] args) {
        show(LocalDate.of(2026, 1, 5));
        show(LocalTime.of(9, 30));
        show(Duration.ofMinutes(5));
    }
}
