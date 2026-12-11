public class Main {
    static int with(int to) {
        return to * 2;
    }

    public static void main(String[] args) {
        int to = 3;
        String uses = "to with uses";
        int requires = with(to);
        System.out.println(uses + " " + requires);
    }
}
