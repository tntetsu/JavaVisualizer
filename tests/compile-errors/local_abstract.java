public class Main {
    interface Shape { double area(); }
    public static void main(String[] args) {
        class Sq implements Shape { }
        System.out.println(new Sq().area());
    }
}
