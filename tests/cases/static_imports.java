import static java.lang.Math.max;
import static java.lang.Math.PI;
import static java.lang.Math.*;
import static java.util.stream.Collectors.toList;
import static java.util.stream.Collectors.joining;
import static java.util.Map.entry;
import java.util.*;

public class Main {
    static int abs(int n) { return -999; }

    static class Circle {
        double r;
        Circle(double r) { this.r = r; }
        double area() { return PI * pow(r, 2); }
    }

    public static void main(String[] args) {
        int best = max(3, max(8, 5));
        System.out.println(best);
        System.out.println(sqrt(16.0) + " " + floorMod(-7, 3));
        System.out.println(abs(-4));
        System.out.printf("%.3f%n", new Circle(2).area());
        List<Integer> big = List.of(1, 5, 9).stream().filter(n -> n > max(2, 3)).collect(toList());
        System.out.println(big);
        System.out.println(List.of("a", "b").stream().map(s -> s + s).collect(joining("-")));
        double E = 1.5;
        System.out.println(E);
    }
}
