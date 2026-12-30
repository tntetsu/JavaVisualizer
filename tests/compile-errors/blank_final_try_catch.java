public class Main {
    public static void main(String[] args) {
        final int u;
        try {
            u = Integer.parseInt("1");
        } catch (NumberFormatException e) {
            u = 2;
        }
    }
}
