// クラスリテラル（Dog.class）と getClass() の比べ（ADR-030）
import java.util.*;
import java.util.function.Function;
public class Main {
    static class Animal { }
    static class Dog extends Animal {
        int age;
        Dog(int age) { this.age = age; }
        @Override
        public boolean equals(Object o) {
            if (o == null || o.getClass() != Dog.class) return false;
            return age == ((Dog) o).age;
        }
        @Override
        public int hashCode() { return Objects.hash(age); }
    }
    interface Shape { }
    enum Color { RED }
    record P(int x) { }
    static class Box<T> { T v; }
    static int count = 0;
    static synchronized void up() { count++; }
    static String kind(Object o) {
        Class<?> c = o.getClass();
        if (c == String.class) return "string";
        if (c.equals(Integer.class)) return "int";
        return c == int[].class ? "array" : "other";
    }
    static <T> int countOf(List<?> xs, Class<T> type) {
        int n = 0;
        for (Object x : xs) {
            if (type.isInstance(x)) n++;
        }
        return n;
    }
    public static void main(String[] args) {
        Class<Dog> c = Dog.class;
        Animal a = new Dog(3);
        System.out.println(c + " " + (a.getClass() == c) + " " + (a.getClass() == Animal.class));
        System.out.println(c.getSimpleName() + " " + c.getName() + " " + Main.Dog.class.getSimpleName());
        System.out.println(Shape.class + " " + Color.class + " " + P.class + " " + Box.class);
        System.out.println(int.class + " " + void.class + " " + int[].class + " " + String[][].class + " " + Dog[].class);
        System.out.println(int.class.getName() + " " + int[].class.getSimpleName() + " " + Dog[][].class.getSimpleName());
        System.out.println(List.class + " " + ArrayList.class + " " + Map.Entry.class + " " + java.util.HashMap.class);
        System.out.println(Runnable.class + " " + Function.class + " " + Math.class + " " + Object.class + " " + Exception.class);
        System.out.println(kind("a") + kind(1) + kind(new int[2]) + kind(2.5));
        System.out.println(new Dog(1).equals(new Dog(1)) + " " + new Dog(1).equals(new Dog(2)) + " " + new Dog(1).equals("x"));
        System.out.println(Animal.class.isInstance(a) + " " + Dog.class.isInstance(new Animal()) + " " + Dog.class.isInstance(null));
        System.out.println(int.class.isInstance(1) + " " + Integer.class.isInstance(1) + " " + Number.class.isInstance(2.5));
        List<Object> xs = new ArrayList<>();
        xs.add("a");
        xs.add(1);
        xs.add("b");
        System.out.println(countOf(xs, String.class) + " " + countOf(xs, Integer.class) + " " + countOf(xs, Object.class));
        Map<Class<?>, Integer> m = new HashMap<>();
        m.put(String.class, 1);
        System.out.println(m.get("z".getClass()) + " " + m.get(Integer.class));
        synchronized (Main.class) {
            up();
        }
        System.out.println(count + " Dog.class");
    }
}
