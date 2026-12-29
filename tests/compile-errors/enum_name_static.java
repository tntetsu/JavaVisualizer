public class Main {
    enum Level {
        LOW;
        static String f() { return name(); }
    }
    public static void main(String[] args) { System.out.println(Level.f()); }
}
