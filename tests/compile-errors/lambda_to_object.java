public class Main {
    public static void main(String[] args) {
        Object o = () -> System.out.println("x");
        System.out.println(o);
    }
}
