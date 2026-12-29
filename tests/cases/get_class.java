import java.util.*;

// getClass()（ADR-029）：名前・== での比べ方・equals の書き方・変数の型
public class Main {
    interface Shape { }
    enum Color { RED, GREEN }
    record Point(int x, int y) { }
    static class Animal implements Shape {
        String name;
        Animal(String name) { this.name = name; }
        String kind() { return getClass().getSimpleName() + ":" + name; }
        @Override public boolean equals(Object o) {
            if (this == o) return true;
            if (o == null || getClass() != o.getClass()) return false;
            Animal a = (Animal) o;
            return name.equals(a.name);
        }
        @Override public int hashCode() { return name.hashCode(); }
        @Override public String toString() { return super.getClass().getName() + "(" + name + ")"; }
    }
    static class Dog extends Animal {
        Dog(String name) { super(name); }
    }
    static class Box<T> {
        T v;
        Box(T v) { this.v = v; }
        String inside() { return v.getClass().getSimpleName(); }
    }
    static void show(Object o) {
        System.out.println(o.getClass() + " | " + o.getClass().getName() + " | " + o.getClass().getSimpleName());
    }
    static Animal nobody;
    static String nameOf(Class<?> c) { return "<" + c.getName() + ">"; }

    public static void main(String[] args) {
        Object[] values = {
            "s", 1, 1L, 2.5, 'c', true, new int[2], new String[2], new int[1][1], new Animal[1], new Integer[0][0], new Object(),
            new ArrayList<Integer>(), new LinkedList<String>(), new ArrayDeque<Integer>(), new Stack<Integer>(), new PriorityQueue<Integer>(),
            new HashMap<String, Integer>(), new TreeMap<String, Integer>(), new LinkedHashMap<String, Integer>(),
            new HashSet<Integer>(), new TreeSet<Integer>(), new StringBuilder("x"), new Random(1), new Thread(), Arrays.asList(1, 2),
            Optional.of(1), Color.RED, new Point(1, 2), new Animal("a"), new Dog("d"), new Box<>("b"), new RuntimeException("r"),
            new Object() { }, new Animal("n") { }, new Animal("n") { }
        };
        for (Object v : values) {
            show(v);
        }
        Animal a = new Animal("Pochi"), d = new Dog("Pochi");
        System.out.println(a.equals(d) + " " + a.equals(new Animal("Pochi")) + " " + d.equals(new Dog("Pochi")) + " " + a.equals(null) + " " + a.equals("Pochi"));
        System.out.println(a.kind() + " " + d.kind() + " " + a + " " + d + " " + new Box<>(3).inside() + new Box<>(d).inside());

        Class<? extends Animal> c = d.getClass();
        Class<?> w = a.getClass();
        var v = "x".getClass();
        Class<? extends Number> n = Integer.valueOf(3).getClass();
        System.out.println(c + " " + w + " " + v + " " + n + " " + (c == w) + " " + (c == new Dog("z").getClass()) + " " + c.equals(d.getClass()));
        System.out.println(nameOf(c) + nameOf("".getClass()) + (c.hashCode() == d.getClass().hashCode()) + c.getClass());
        List<Class<?>> seen = new ArrayList<>();
        for (Object o : new Object[] { a, d, a, 1, "s", 2 }) {
            if (!seen.contains(o.getClass())) seen.add(o.getClass());
        }
        System.out.println(seen);
        try {
            throw new IllegalStateException("bad");
        } catch (RuntimeException e) {
            System.out.println(e.getClass().getSimpleName() + ": " + e.getMessage());
        }
        try {
            nobody.getClass();
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
    }
}
