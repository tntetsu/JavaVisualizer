import java.io.*;
import java.lang.reflect.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * TimeEcho.java — java.time の計算の結果を書き出す（tests/time.test.js が、こちらのエンジンと比べる。ADR-038）
 *
 * 標準入力の 1 行が 1 件：「クラス|メソッド|値（static なら空）|型:引数…」（区切りはタブ）。例外は「!クラス: 文面」と書く。
 */
public class TimeEcho {
    static final Map<String, Class<?>> TYPES = Map.of("LocalDate", LocalDate.class, "LocalTime", LocalTime.class, "LocalDateTime", LocalDateTime.class, "Period", Period.class,
        "Duration", Duration.class, "DateTimeFormatter", DateTimeFormatter.class, "DayOfWeek", DayOfWeek.class, "Month", Month.class, "ChronoUnit", ChronoUnit.class);

    static Object value(String type, String s) {
        return switch (type) {
            case "int" -> Integer.parseInt(s);
            case "long" -> Long.parseLong(s);
            case "boolean" -> Boolean.parseBoolean(s);
            case "String" -> s;
            case "LocalDate" -> LocalDate.parse(s);
            case "LocalTime" -> LocalTime.parse(s);
            case "LocalDateTime" -> LocalDateTime.parse(s);
            case "Period" -> Period.parse(s);
            case "Duration" -> Duration.parse(s);
            case "DayOfWeek" -> DayOfWeek.valueOf(s);
            case "Month" -> Month.valueOf(s);
            case "ChronoUnit" -> ChronoUnit.valueOf(s);
            case "DateTimeFormatter" -> DateTimeFormatter.ofPattern(s);
            default -> throw new IllegalStateException(type);
        };
    }

    static boolean fits(Class<?> p, Object v) {
        return p == int.class ? v instanceof Integer : p == long.class ? v instanceof Long : p == boolean.class ? v instanceof Boolean : p.isInstance(v);
    }

    static String run(String[] p) throws Throwable {
        Object self = p[2].isEmpty() ? null : value(p[0], p[2]);
        Object[] xs = new Object[p.length - 3];
        for (int i = 0; i < xs.length; i++) { int c = p[i + 3].indexOf(':'); xs[i] = value(p[i + 3].substring(0, c), p[i + 3].substring(c + 1)); }
        for (Method m : TYPES.get(p[0]).getMethods()) {
            if (!m.getName().equals(p[1]) || m.getParameterCount() != xs.length || Modifier.isStatic(m.getModifiers()) != (self == null) || m.isBridge()) continue;
            boolean ok = true;
            for (int i = 0; i < xs.length; i++) ok &= fits(m.getParameterTypes()[i], xs[i]);
            if (!ok) continue;
            try {
                Object r = m.invoke(self, xs);
                return r instanceof Object[] rs ? Arrays.toString(rs) : String.valueOf(r);
            } catch (InvocationTargetException e) {
                throw e.getCause();
            }
        }
        throw new IllegalStateException("no method " + String.join("|", p));
    }

    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        PrintStream out = new PrintStream(new FileOutputStream(FileDescriptor.out), false, "UTF-8");
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isEmpty()) continue;
            String r;
            try { r = run(line.split("\t", -1)); } catch (Throwable e) { r = "!" + e.getClass().getSimpleName() + ": " + e.getMessage(); }
            out.println(r);
        }
        out.flush();
    }
}
