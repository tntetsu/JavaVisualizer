public class Main {
    static class Animal { }
    static class Dog extends Animal { }
    public static void main(String[] args) {
        Class<Animal> c = Dog.class;
        System.out.println(c);
    }
}
