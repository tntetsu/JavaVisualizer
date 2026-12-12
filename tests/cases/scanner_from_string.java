import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner a = new Scanner("1 2\nhello world\n3.5");
        int x = a.nextInt();
        int y = a.nextInt();
        a.nextLine();
        String line = a.nextLine();
        double d = a.nextDouble();
        System.out.println(x + y + " " + line + " " + d + " " + a.hasNext());
        Scanner b = new Scanner("10 20 30");
        int sum = 0;
        while (b.hasNextInt()) {
            sum += b.nextInt();
        }
        System.out.println(sum);
        Scanner in = new Scanner(System.in);
        String text = in.nextLine();
        Scanner words = new Scanner(text);
        int count = 0;
        while (words.hasNext()) {
            System.out.println(words.next());
            count++;
        }
        System.out.println(count + " " + in.nextInt());
        try {
            new Scanner("x").nextInt();
        } catch (InputMismatchException e) {
            System.out.println(e);
        }
    }
}
