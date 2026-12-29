// Object・Throwable から継いだメソッドを、受け手なし・super. で呼ぶ（ADR-029 と一緒に直した）
public class Main {
    static class A {
        int own() { return hashCode() == this.hashCode() && toString().length() > 0 ? 1 : 0; }
        public String toString() { return "A"; }
    }
    static class B extends A {
        String twice() { return super.toString() + toString(); }
        boolean same(Object o) { return equals(o) && super.equals(o); }
    }
    static class P {
        public int hashCode() { return 31; }
    }
    static class N {
        public int hashCode() { return super.hashCode() * 0 - 1; }
        public String toString() { return "<" + super.toString() + ">"; }
    }
    static class MyError extends Exception {
        int code;
        MyError(String m, int code) { super(m); this.code = code; }
        String describe() { return "[" + getMessage() + "/" + code + "]"; }
    }
    static class Loud extends MyError {
        Loud() { super("loud", 2); }
        public String getMessage() { return super.getMessage() + "!"; }
    }
    static A none;
    int top() { return hashCode() == hashCode() ? 5 : 6; }
    public static void main(String[] args) {
        B b = new B();
        System.out.println(b.own() + b.twice() + b.same(b) + b.same(null));
        System.out.println(new P() + " " + new N());
        System.out.println(new MyError("x", 1).describe() + new Loud().describe());
        System.out.println(new MyError(null, 3).getMessage() + 1);
        System.out.println(new Main().top());
        try {
            none.hashCode();
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
        try {
            none.toString();
        } catch (NullPointerException e) {
            System.out.println(e.getMessage());
        }
    }
}
