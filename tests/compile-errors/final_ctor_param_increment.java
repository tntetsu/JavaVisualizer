public class Main {
    int v;
    Main(final int v) { this.v = v; v++; }
    public static void main(String[] args) { System.out.println(new Main(1).v); }
}
