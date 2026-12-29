public class Main {
    static class Bad {
        static int v;
        static {
            System.out.println("in");
            v = Integer.parseInt("x");
        }
    }
    static class Bad2 { static int v = 1 / 0; }
    static class Child extends Bad2 { static int w = 1; }
    static class Own { static int v; static { if (v == 0) throw new Error("stop"); } }
    static class Item {
        int[] cells;
        { cells = new int[2]; cells[2] = 1; }
    }
    public static void main(String[] args) {
        try { System.out.println(Bad.v); } catch (ExceptionInInitializerError e) { System.out.println(e + " / " + e.getMessage() + " / " + e.getCause()); }
        try { System.out.println(Bad.v); } catch (NoClassDefFoundError e) { System.out.println(e); }
        try { System.out.println(Child.w); } catch (LinkageError e) { System.out.println(e.getCause()); }
        try { new Child(); } catch (Error e) { System.out.println(e); }
        try { System.out.println(Own.v); } catch (Error e) { System.out.println(e); }
        try { new Item(); } catch (ArrayIndexOutOfBoundsException e) { System.out.println(e.getMessage()); }
        Item i = null;
        System.out.println(i);
    }
}
