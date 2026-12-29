public class Main {
    static int f() { Node n = new Node(); return n.v; }
    public static void main(String[] args) {
        class Node { int v = 1; }
        System.out.println(new Node().v);
    }
}
