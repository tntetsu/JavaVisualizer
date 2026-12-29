import java.util.*;

public class Main {
    static final int SIZE;
    static int[] squares = new int[4];
    static Map<String, Integer> prices = new HashMap<>();
    static {
        SIZE = squares.length;
        for (int i = 0; i < SIZE; i++) {
            squares[i] = i * i;
        }
        prices.put("apple", 120);
        prices.put("banana", 80);
    }
    static int total = squares[3] + prices.get("banana");

    static class Counter {
        static int made = 0;
        int id;
        String label = "c";
        {
            made++;
            id = made;
            String mark = "#";
            label = label + mark + id;
        }
        int twice = id * 2;
    }

    static class Shape {
        String log = "";
        { log += "A"; }
        Shape() { log += "B"; }
        Shape(int n) { this(); log += n; }
    }

    static class Circle extends Shape {
        final int r;
        { log += "C"; }
        Circle(int r) { super(7); this.r = r; log += "D"; }
    }

    static class Point {
        int x = 5;
        int y = x + 1;
        int z;
        { z = x * 10; x++; }
        Point(int x, int z) { this.x += x; }
    }

    static class Lazy {
        static { System.out.println("Lazy is ready"); }
        static int value = 3;
    }

    enum Level {
        LOW, HIGH;
        static final Map<String, Level> BY_NAME = new TreeMap<>();
        static {
            for (Level v : values()) BY_NAME.put(v.name().toLowerCase(), v);
        }
    }

    interface Greeter { String greet(); }

    public static void main(String[] args) {
        System.out.println(SIZE + " " + Arrays.toString(squares) + " " + total);
        Counter a = new Counter();
        Counter b = new Counter();
        System.out.println(a.label + " " + b.label + " " + b.twice + " " + Counter.made);
        System.out.println(new Shape().log + " " + new Shape(1).log + " " + new Circle(2).log);
        Point p = new Point(100, 200);
        System.out.println(p.x + " " + p.y + " " + p.z);
        System.out.println("before");
        System.out.println(Lazy.value);
        System.out.println(Level.BY_NAME.get("high"));
        String name = "Aoi";
        Greeter g = new Greeter() {
            String text;
            { text = "Hello, " + name; }
            public String greet() { return text; }
        };
        System.out.println(g.greet());
        System.out.format("%s-%03d%n", "id", 7);
        System.out.format("done%n");
    }
}
