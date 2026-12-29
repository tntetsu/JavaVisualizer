public class Main {
    static class Animal {
        void speak(int times) { }
        static void create() { }
        private void secret() { }
    }
    static class Dog extends Animal {
        int age = 1;
        @Override
        void speak(long times) { }
    }
    public static void main(String[] args) {
        System.out.println("ok");
    }
}
