import java.util.ArrayList;

// 自作の総称クラス・総称メソッド：呼び出しごとに型パラメータ T が何に決まったかを、
// コールスタック（<Integer>max）と変数の型（Integer a）で見る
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
            value = v;
        }
    }

    static class Stack<T> {
        private ArrayList<T> items = new ArrayList<>();

        void push(T x) {
            items.add(x);
        }

        T pop() {
            T top = items.remove(items.size() - 1);
            return top;
        }
    }

    // T は「compareTo で比べられる型」に限る
    static <T extends Comparable<T>> T max(T a, T b) {
        if (a.compareTo(b) >= 0) {
            return a;
        }
        return b;
    }

    public static void main(String[] args) {
        int x = max(3, 5);                     // T は Integer
        String s = max("cat", "dog");          // T は String
        Box<String> box = new Box<>("Java");
        box.set("Go");
        String lang = box.get();
        Stack<Integer> st = new Stack<>();
        st.push(10);
        st.push(20);
        int top = st.pop();
        System.out.println(x + " " + s + " " + lang + " " + top);
    }
}
