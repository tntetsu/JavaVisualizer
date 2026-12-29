public class Main {
    public static void main(String[] args) {
        int k = 1;
        class Node { void up() { k = 2; } }
        new Node().up();
    }
}
