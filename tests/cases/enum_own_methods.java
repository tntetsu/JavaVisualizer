public class Main {
    enum Level {
        LOW, MID, HIGH;
        String label() { return name().toLowerCase() + ordinal(); }
        Level next() { return values()[(ordinal() + 1) % values().length]; }
        boolean above(Level o) { return compareTo(o) > 0; }
        static Level parse(String s) { return valueOf(s.toUpperCase()); }
        static int count() { return values().length; }
    }
    enum Coin {
        ONE(1), TEN(10);
        final int yen;
        int twice;
        { twice = -1; }
        Coin(int yen) { this.yen = yen; twice = yen * 2; }
    }
    public static void main(String[] args) {
        System.out.println(Level.LOW.label() + " " + Level.HIGH.next() + " " + Level.MID.above(Level.LOW));
        System.out.println(Level.parse("mid") + " " + Level.count());
        System.out.println(Coin.TEN.twice + " " + Coin.ONE.yen);
    }
}
