public class Main {
    interface Box<T> {
        T get();
    }

    public static void main(String[] args) {
        Box<String> b = () -> 5;
    }
}
