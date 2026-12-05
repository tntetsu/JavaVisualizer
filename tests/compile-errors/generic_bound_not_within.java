public class Main {
    static class Sorted<T extends Comparable<T>> {
        T top;
    }
    public static void main(String[] args) {
        Sorted<Object> s = new Sorted<>();
    }
}
