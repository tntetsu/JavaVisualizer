public class Main {
    record P(int x) {
        { System.out.println("x"); }
    }
    public static void main(String[] args) { new P(1); }
}
