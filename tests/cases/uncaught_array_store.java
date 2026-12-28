public class Main {
    static class Animal { }
    static class Dog extends Animal { }
    static class Cat extends Animal { }
    public static void main(String[] args) {
        Animal[] pets = new Dog[2];
        pets[0] = new Dog();
        System.out.println(pets instanceof Dog[]);
        pets[1] = new Cat();
    }
}
