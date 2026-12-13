public class Main {
    public static void main(String[] args) {
        outer:
        for (int i = 0; i < 3; i++) {
            outer:
            while (i > 5) {
                break outer;
            }
        }
    }
}
