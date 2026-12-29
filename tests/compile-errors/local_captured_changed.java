public class Main {
    public static void main(String[] args) {
        int k = 1;
        k++;
        class Node { int v() { return k; } }
        System.out.println(new Node().v());
    }
}
