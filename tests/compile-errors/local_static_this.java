public class Main {
    int base = 1;
    public static void main(String[] args) {
        class Node { int v() { return base; } }
        System.out.println(new Node().v());
    }
}
