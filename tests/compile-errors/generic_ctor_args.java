public class Main {
    static class Box<T> {
        T value;
        Box(T value) { this.value = value; }
    }
    public static void main(String[] args) {
        Box<String> b = new Box<String>(3);
    }
}
