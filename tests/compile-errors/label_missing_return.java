public class Main {
    public static void main(String[] args) {
        System.out.println(f());
    }

    static int f() {
        outer:
        while (true) {
            while (true) {
                break outer;
            }
        }
    }
}
