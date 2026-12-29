public class Main {
    public static void main(String[] args) {
        Object o = (String) () -> "a";
        System.out.println(o);
    }
}
