public class Main {
    public static void main(String[] args) {
        int k = 1;
        record P(int x) { int sum() { return x + k; } }
        System.out.println(new P(1).sum());
    }
}
