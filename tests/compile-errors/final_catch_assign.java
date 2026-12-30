public class Main {
    public static void main(String[] args) {
        try { throw new RuntimeException("r"); } catch (final RuntimeException ex) { ex = null; }
    }
}
