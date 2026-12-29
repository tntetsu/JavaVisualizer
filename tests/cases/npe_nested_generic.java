// 入れ子のクラス・総称のクラスのメソッドを null に対して呼んだときの、例外の説明の名前
public class Main {
    static class Box<T> {
        T v;
        Box<T> next;
        T get() { return v; }
        int put(T a, int b) { return b; }
        void run(int k) {
            try {
                if (k == 0) next.get();
                if (k == 1) this.next.put(null, 1);
                if (k == 2) v.toString();
                if (k == 3) next.next.v = v;
                if (k == 4) this.get().equals(v);
            } catch (NullPointerException e) { System.out.println(k + " " + e.getMessage()); }
        }
    }
    static class Num<T extends Comparable<T>> {
        T v;
        Integer n;
        Num<T> with(Num<T> o, String s, Integer i, int[] xs) { return null; }
        void run(int k) {
            try {
                if (k == 0) v.compareTo(v);
                if (k == 1) v.toString();
                if (k == 2) with(this, "", 1, null).with(null, "", 1, null);
                if (k == 3) with(this, "", 1, null).run(1);
                if (k == 4) super.toString().length();
            } catch (NullPointerException e) { System.out.println(k + " " + e.getMessage()); }
        }
    }
    static Box<String> make() { return null; }
    static void direct() {
        try { make().get(); } catch (NullPointerException e) { System.out.println(e.getMessage()); }
        try { new Box<String>().get().length(); } catch (NullPointerException e) { System.out.println(e.getMessage()); }
    }
    public static void main(String[] args) {
        for (int k = 0; k < 5; k++) {
            new Box<String>().run(k);
        }
        for (int k = 0; k < 5; k++) {
            new Num<Integer>().run(k);
        }
        direct();
    }
}
