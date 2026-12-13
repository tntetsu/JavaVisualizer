public class Main {
    public static void main(String[] args) {
        int x = 0;
        block:
        {
            x++;
            if (x > 0) continue block;
        }
    }
}
