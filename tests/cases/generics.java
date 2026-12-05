import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

// 自作の総称クラス・総称メソッド（ADR-015）。本物の Java と、出力と変数の状態の変化を比べる
public class Main {
    static class Box<T> {
        private T value;

        Box(T value) {
            this.value = value;
        }

        T get() {
            return value;
        }

        void set(T v) {
            T old = value;
            value = v;
            System.out.println("set: " + old + " -> " + v);
        }

        <R> Box<R> map(Function<T, R> f) {
            R r = f.apply(value);
            return new Box<>(r);
        }
    }

    static class Pair<K, V> {
        K key;
        V val;

        Pair(K key, V val) {
            this.key = key;
            this.val = val;
        }

        Pair<V, K> swap() {
            return new Pair<>(val, key);
        }

        public String toString() {
            return "(" + key + ", " + val + ")";
        }
    }

    static class Stack<T> {
        private ArrayList<T> items = new ArrayList<>();

        void push(T x) {
            items.add(x);
        }

        T pop() {
            T top = items.get(items.size() - 1);
            items.remove(items.size() - 1);
            return top;
        }

        boolean isEmpty() {
            return items.isEmpty();
        }
    }

    // 配列で作るスタック（(T[]) new Object[n]）
    static class ArrayStack<T> {
        private T[] data;
        private int size;

        @SuppressWarnings("unchecked")
        ArrayStack(int cap) {
            data = (T[]) new Object[cap];
        }

        void push(T x) {
            data[size] = x;
            size++;
        }

        T peek() {
            return data[size - 1];
        }
    }

    static class Animal {
        String name;

        Animal(String name) {
            this.name = name;
        }

        String sound() {
            return "...";
        }
    }

    static class Dog extends Animal {
        Dog(String name) {
            super(name);
        }

        String sound() {
            return "Wan";
        }
    }

    static class Student implements Comparable<Student> {
        String name;
        int score;

        Student(String name, int score) {
            this.name = name;
            this.score = score;
        }

        public int compareTo(Student o) {
            return score - o.score;
        }
    }

    static <T extends Comparable<T>> T max(T a, T b) {
        int c = a.compareTo(b);
        if (c >= 0) return a;
        return b;
    }

    static <T> void printAll(T[] items) {
        for (T x : items) System.out.print(x + " ");
        System.out.println();
    }

    static <T> T first(List<T> xs) {
        T f = xs.get(0);
        return f;
    }

    static <T extends Comparable<T>> T maxOf(List<T> xs) {
        T best = xs.get(0);
        for (T x : xs) {
            best = max(best, x);
        }
        return best;
    }

    static <T extends Animal> String call(T a) {
        String s = a.name + ": " + a.sound();
        return s;
    }

    static <K, V> Pair<K, V> pairOf(K k, V v) {
        Pair<K, V> p = new Pair<>(k, v);
        return p;
    }

    static <T> int count(T[] xs, T target) {
        int n = 0;
        for (T x : xs) {
            if (x.equals(target)) n++;
        }
        return n;
    }

    public static void main(String[] args) {
        int x = max(3, 5);
        double d = max(2.5, 1.5);
        String s = max("apple", "banana");
        Integer y = Main.<Integer>max(7, 2);
        Student best = max(new Student("A", 70), new Student("B", 85));
        System.out.println(x + " " + d + " " + s + " " + y + " " + best.name);

        Box<String> b = new Box<>("go");
        b.set("java");
        String v = b.get();
        Box<Integer> len = b.map(t -> t.length());
        var c = new Box<>(10);
        int w = c.get() + len.get();
        System.out.println(v + " " + w);

        Pair<String, Integer> p = new Pair<>("age", 20);
        Pair<Integer, String> q = p.swap();
        Pair<String, Double> r = pairOf("pi", 3.14);
        System.out.println(p + " " + q + " " + r + " " + q.key);

        printAll(new String[] { "a", "b" });
        printAll(new Integer[] { 1, 2, 3 });
        List<Integer> xs = new ArrayList<>();
        xs.add(4);
        xs.add(9);
        xs.add(2);
        Integer f = first(xs);
        int m = maxOf(xs);
        System.out.println(f + " " + m);

        Stack<String> st = new Stack<>();
        st.push("x");
        st.push("y");
        while (!st.isEmpty()) System.out.print(st.pop());
        System.out.println();

        ArrayStack<Integer> as = new ArrayStack<>(4);
        as.push(5);
        as.push(6);
        int top = as.peek();
        System.out.println(top);

        String said = call(new Dog("Pochi"));
        System.out.println(said);
        int k = count(new String[] { "a", "b", "a" }, "a");
        System.out.println(k);
    }
}
