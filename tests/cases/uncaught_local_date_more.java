import static java.time.temporal.ChronoUnit.DAYS;
import static java.time.DayOfWeek.*;
import static java.time.LocalDate.of;
import java.time.*;
import java.util.*;
import java.util.stream.*;
public class Main {
    record Event(String name, LocalDateTime at) {}
    interface Clock { LocalDate today(); }
    static LocalDate nextMonday(LocalDate d) {
        while (d.getDayOfWeek() != MONDAY) d = d.plusDays(1);
        return d;
    }
    public static void main(String[] args) {
        System.out.println(DAYS.between(of(2026, 1, 1), of(2026, 12, 31)) + " " + nextMonday(of(2026, 12, 29)));
        List<Event> es = List.of(new Event("b", LocalDateTime.of(2026, 5, 1, 10, 0)), new Event("a", LocalDateTime.of(2026, 4, 1, 9, 30, 15)));
        System.out.println(es);
        System.out.println(es.stream().map(Event::at).sorted().map(LocalDateTime::toLocalDate).collect(Collectors.toList()));
        Map<Month, Long> per = es.stream().collect(Collectors.groupingBy(e -> e.at().getMonth(), TreeMap::new, Collectors.counting()));
        System.out.println(per);
        LocalDate[] ds = { of(2026, 3, 1), of(2025, 3, 1) };
        Arrays.sort(ds);
        System.out.println(Arrays.toString(ds) + " " + Collections.max(List.of(ds)) + " " + Objects.hash(ds[0], 1));
        Set<LocalDate> holidays = new HashSet<>(List.of(of(2026, 1, 1), of(2026, 5, 5), of(2026, 11, 3)));
        System.out.println(holidays + " " + holidays.contains(LocalDate.parse("2026-05-05")));
        Clock c = () -> of(2026, 7, 7);
        System.out.println(c.today().getClass() + " " + MONDAY.getClass().getSimpleName() + " " + c.today().getClass().getSimpleName());
        LocalDate n = null;
        long days = 0; int step = 7; Integer boxed = 3;
        for (LocalDate d = of(2026, 1, 1); !d.isAfter(of(2026, 2, 1)); d = d.plusDays(step)) days++;
        System.out.println(days + " " + of(2026, 1, 1).plusDays(boxed) + String.format(" %s %10s|", of(2026, 1, 1), LocalTime.NOON));
        System.out.println((LocalDate.now().isAfter(of(2020, 1, 1))) + " " + (n == null) + " " + switch (of(2026, 1, 3).getDayOfWeek()) { case SATURDAY, SUNDAY -> 1; case MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY -> 0; });
        n.getYear();
    }
}
