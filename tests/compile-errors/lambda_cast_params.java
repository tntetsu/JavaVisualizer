public class Main {
    public static void main(String[] args) {
        Object o = (Runnable) x -> System.out.println(x);
        System.out.println(o);
    }
}
