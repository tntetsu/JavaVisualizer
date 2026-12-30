public class Main {
    public static void main(String[] args) {
        final int u;
        outer:
        for (int i = 0; i < 3; i++) {
            for (int j = 0; j < 3; j++) {
                if (j == 1) { u = 1; continue outer; }
            }
        }
    }
}
