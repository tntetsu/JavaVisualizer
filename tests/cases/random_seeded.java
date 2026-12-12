import java.util.*;

public class Main {
    public static void main(String[] args) {
        Random rnd = new Random(42);
        System.out.println(rnd.nextInt(6) + 1);
        rnd.nextInt(6);
        System.out.println(rnd.nextInt());
        System.out.println(rnd.nextDouble());
        System.out.println(rnd.nextBoolean());
        System.out.println(rnd.nextLong());
        System.out.println(rnd.nextGaussian());
        System.out.println(rnd.nextGaussian());
        System.out.println(rnd.nextInt(-5, 5));
        rnd.setSeed(123L);
        System.out.println(rnd.nextInt(100));
        List<Integer> xs = new ArrayList<>(List.of(1, 2, 3, 4, 5));
        Collections.shuffle(xs, new Random(7));
        System.out.println(xs);
        Integer b = 10;
        System.out.println(rnd.nextInt(b));
        try {
            rnd.nextInt(0);
        } catch (IllegalArgumentException e) {
            System.out.println(e.getMessage());
        }
        try {
            rnd.nextInt(5, 5);
        } catch (IllegalArgumentException e) {
            System.out.println(e.getMessage());
        }
        try {
            Collections.shuffle(List.of(1, 2), new Random(1));
        } catch (UnsupportedOperationException e) {
            System.out.println("UOE " + e.getMessage());
        }
        Random dice = new Random(2026);
        int[] counts = new int[6];
        for (int i = 0; i < 12; i++) {
            int face = dice.nextInt(6);
            counts[face]++;
        }
        System.out.println(Arrays.toString(counts));
        long total = 0;
        for (int seed = -3; seed <= 3; seed++) {
            Random r = new Random(seed);
            total += r.nextLong() % 1000;
            System.out.println(seed + " " + r.nextInt(1 << 20) + " " + r.nextInt(7) + " " + r.nextInt(-1000000000, 1500000000));
        }
        System.out.println(total);
    }
}
