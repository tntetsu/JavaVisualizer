import java.util.*;
import java.util.stream.*;

public class Main {
    public static void main(String[] args) {
        List<List<Integer>> nested = List.of(List.of(1, 2), List.of(3), List.of());
        List<Integer> flat = nested.stream().flatMap(xs -> xs.stream()).collect(Collectors.toList());
        System.out.println(flat);
        List<String> lines = List.of("a b", "c");
        List<String> words = lines.stream().flatMap(s -> Arrays.stream(s.split(" "))).map(String::toUpperCase).toList();
        System.out.println(words);
        Stream.of(1, 2)
            .flatMap(x -> {
                System.out.println("outer " + x);
                return Stream.of(x, x * 10).peek(y -> System.out.println("inner " + y));
            })
            .filter(y -> y > 1)
            .forEach(y -> System.out.println("got " + y));
        int sum = Stream.of(List.of(1, 2), List.of(3)).flatMap(List::stream).mapToInt(Integer::intValue).sum();
        System.out.println(sum);
        List<Integer> tri = IntStream.range(1, 4).flatMap(i -> IntStream.range(0, i)).boxed().toList();
        System.out.println(tri);
        int first = Stream.of(1, 2, 3).flatMap(x -> Stream.of(x, x)).peek(x -> System.out.println("peek " + x)).findFirst().get();
        System.out.println(first);
        System.out.println(Stream.of("a", "bb").flatMap(w -> w.length() > 1 ? Stream.of(w, w) : null).toList());
        long n = Stream.of(List.of(1), List.<Integer>of()).flatMap(List::stream).count();
        System.out.println(n);
    }
}
