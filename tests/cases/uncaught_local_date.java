import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;

public class Main {
    static class Task {
        final String name;
        final LocalDate due;
        Task(String name, LocalDate due) { this.name = name; this.due = due; }
        LocalDate due() { return due; }
        boolean late(LocalDate today) { return due.isBefore(today); }
    }

    static String kind(LocalDate d) {
        return switch (d.getDayOfWeek()) {
            case SATURDAY, SUNDAY -> "weekend";
            default -> "weekday";
        };
    }

    static int age(LocalDate born, LocalDate today) {
        return Period.between(born, today).getYears();
    }

    static String season(Month m) {
        switch (m) {
            case DECEMBER: case JANUARY: case FEBRUARY: return "winter";
            case MARCH: case APRIL: case MAY: return "spring";
            default: return "other";
        }
    }

    public static void main(String[] args) {
        LocalDate today = LocalDate.of(2026, 12, 29);
        LocalDate end = LocalDate.of(2027, Month.JANUARY, 31);
        System.out.println(today + " " + end + " " + today.getYear() + "/" + today.getMonthValue() + "/" + today.getDayOfMonth());
        System.out.println(today.getDayOfWeek() + " " + today.getMonth() + " " + today.getDayOfYear() + " " + today.isLeapYear() + " " + today.lengthOfMonth());
        System.out.println(ChronoUnit.DAYS.between(today, end) + " " + ChronoUnit.WEEKS.between(today, end) + " " + today.until(end) + " " + today.until(end, ChronoUnit.MONTHS));
        LocalDate d = end;
        for (int i = 0; i < 3; i++) {
            d = d.plusMonths(1);
            System.out.println(d + " " + kind(d));
        }
        System.out.println(age(LocalDate.of(2005, 12, 30), today) + " " + season(today.getMonth()) + " " + season(d.getMonth()));
        System.out.println(today.isBefore(end) + " " + today.isAfter(end) + " " + today.equals(LocalDate.parse("2026-12-29")) + " " + (today == LocalDate.parse("2026-12-29")) + " " + today.compareTo(end));

        List<Task> tasks = new ArrayList<>(List.of(new Task("report", LocalDate.of(2027, 1, 8)), new Task("quiz", LocalDate.of(2026, 12, 20)), new Task("exam", LocalDate.of(2027, 1, 20))));
        tasks.sort(Comparator.comparing(Task::due));
        for (Task t : tasks) System.out.println(t.name + " " + t.due + (t.late(today) ? " late" : ""));
        Map<LocalDate, String> plan = new TreeMap<>();
        plan.put(end, "end");
        plan.put(today, "today");
        Map<LocalDate, Integer> count = new HashMap<>();
        for (int i = 0; i < 14; i++) count.merge(today.plusDays(i % 10), 1, Integer::sum);
        System.out.println(plan + " " + count);

        LocalTime open = LocalTime.of(9, 30), close = open.plusHours(8).plusMinutes(45);
        Duration len = Duration.between(open, close);
        System.out.println(open + " " + close + " " + len + " " + len.toMinutes() + " " + len.toHoursPart() + ":" + len.toMinutesPart());
        LocalDateTime meeting = today.atTime(18, 0);
        LocalDateTime next = meeting.plusHours(30).withMinute(15);
        System.out.println(meeting + " " + next + " " + next.toLocalDate() + " " + next.toLocalTime() + " " + Duration.between(meeting, next).toHours());
        DateTimeFormatter f = DateTimeFormatter.ofPattern("yyyy/MM/dd (E) HH:mm");
        System.out.println(next.format(f) + " " + LocalDate.parse("2026/01/05", DateTimeFormatter.ofPattern("yyyy/MM/dd")));
        System.out.println(DayOfWeek.MONDAY.plus(8) + " " + DayOfWeek.of(7) + " " + DayOfWeek.valueOf("FRIDAY").getValue() + " " + Month.of(2).maxLength() + " " + Arrays.toString(DayOfWeek.values()) + " " + ChronoUnit.HALF_DAYS);

        String[] texts = { "2026-02-30", "2026-13-01", "2026/01/05", "2026-1-5" };
        for (String s : texts) {
            try {
                System.out.println(LocalDate.parse(s));
            } catch (DateTimeParseException e) {
                System.out.println(e.getMessage());
            }
        }
        try {
            LocalDate.of(2026, 2, 29);
        } catch (DateTimeException e) {
            System.out.println(e);
        }
        {
            Object o = today;
            if (o instanceof LocalDate x) System.out.println(x.plusWeeks(1) + " " + o.hashCode() + " " + open.hashCode() + " " + meeting.hashCode() + " " + len.hashCode());
        }
        System.out.println(LocalDate.of(2023, 1, 1).minusDays(1).withDayOfMonth(1) + " " + Period.ofMonths(14).normalized() + " " + today.plus(Period.of(1, 2, 3)) + " " + today.minus(2, ChronoUnit.WEEKS));
        LocalDate.of(2026, 4, 31);
    }
}
