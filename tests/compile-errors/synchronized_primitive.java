public class Main {
    public static void main(String[] args) {
        int n = 1;
        synchronized (n) {
            System.out.println(n);
        }
    }
}
