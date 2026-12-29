public class Main {
    static class Animal {
        void speak(int times) { }
        static void create() { }
        private void secret() { }
    }
    static class Dog extends Animal {
        @Override public String tostring() { return "dog"; }
    }
    public static void main(String[] args) {
        System.out.println("ok");
    }
}
