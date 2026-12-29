import java.time.*;
import java.time.temporal.ChronoUnit;
import java.time.format.*;
import java.util.*;
public class Main {
    static <T extends Comparable<T>> T top(List<T> xs) { return xs.get(0); }
    public static void main(String[] args) {
        LocalDate a = LocalDate.of(2026, 12, 29); LocalTime t = LocalTime.NOON; LocalDateTime dt = a.atTime(t); int x = 1; String s = "2026-01-05";
        String r = switch (a.getDayOfWeek()) { case MONDAY -> "m"; };
    }
}
