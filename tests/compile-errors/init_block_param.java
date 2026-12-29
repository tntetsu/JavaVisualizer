public class Main {
    static class P {
        int x;
        { x = size; }
        P(int size) { }
    }
    public static void main(String[] args) { new P(1); }
}
