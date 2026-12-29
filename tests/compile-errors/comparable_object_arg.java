public class Main {
    static class C implements Comparable<C> {
        public int compareTo(Object o) { return 0; }
    }
    public static void main(String[] args) {
        System.out.println("ok");
    }
}
