public class Main {
    static <T extends Integer> String name(T t) {
        switch (t) { case 3: return "three"; default: return "other"; }
    }
    public static void main(String[] args) { System.out.println(name(3)); }
}
