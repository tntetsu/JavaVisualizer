import java.util.*;
import java.util.stream.*;

// 入れる先のマップを自分で決める groupingBy・toMap（ADR-038 で直した）
public class Main {
    enum Size { SMALL, LARGE }

    static Size size(String s) { return s.length() > 4 ? Size.LARGE : Size.SMALL; }

    public static void main(String[] args) {
        List<String> words = List.of("pear", "apple", "fig", "banana", "kiwi", "cherry", "date");
        TreeMap<Integer, Long> byLen = words.stream().collect(Collectors.groupingBy(String::length, TreeMap::new, Collectors.counting()));
        System.out.println(byLen + " " + byLen.firstKey());
        Map<Character, List<String>> byHead = words.stream().collect(Collectors.groupingBy(w -> w.charAt(0), () -> new TreeMap<Character, List<String>>(Comparator.reverseOrder()), Collectors.toList()));
        System.out.println(byHead);
        Map<Size, List<String>> bySize = words.stream().collect(Collectors.groupingBy(w -> size(w), LinkedHashMap::new, Collectors.toList()));
        System.out.println(bySize);
        Map<String, Integer> lens = words.stream().collect(Collectors.toMap(w -> w, w -> w.length(), (a, b) -> a, TreeMap::new));
        System.out.println(lens);
        LinkedHashMap<Integer, String> joined = words.stream().collect(Collectors.toMap(String::length, w -> w, (a, b) -> a + "+" + b, LinkedHashMap::new));
        System.out.println(joined);
    }
}
