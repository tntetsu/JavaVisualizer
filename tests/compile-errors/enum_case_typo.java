public class Main {
    enum Color { RED, GREEN }
    public static void main(String[] args) {
        Color c = Color.RED;
        switch (c) {
            case RED: System.out.println("r"); break;
            case GREAN: System.out.println("g"); break;
        }
    }
}
