public class Main {
    public static void main(String[] args) {
        try (AutoCloseable r = () -> System.out.println("closed")) {
            System.out.println("body");
        }
    }
}
