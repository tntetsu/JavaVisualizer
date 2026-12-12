import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<Integer> xs = Arrays.asList(3, 1, 2);
        System.out.println(xs.removeIf(x -> x > 5));
        System.out.println(xs.remove(Integer.valueOf(9)));
        System.out.println(xs.addAll(List.of()));
        try {
            xs.remove(Integer.valueOf(3));
        } catch (UnsupportedOperationException e) {
            System.out.println("remove " + e);
        }
        try {
            xs.clear();
        } catch (UnsupportedOperationException e) {
            System.out.println("clear " + e);
        }
        try {
            xs.removeIf(x -> x > 2);
        } catch (UnsupportedOperationException e) {
            System.out.println("removeIf " + e);
        }
        try {
            xs.remove(0);
        } catch (UnsupportedOperationException e) {
            System.out.println("remove0 " + e);
        }
        try {
            xs.addAll(List.of(4));
        } catch (UnsupportedOperationException e) {
            System.out.println("addAll " + e);
        }
        Iterator<Integer> it = xs.iterator();
        it.next();
        try {
            it.remove();
        } catch (UnsupportedOperationException e) {
            System.out.println("it " + e);
        }
        List<String> empty = Arrays.asList();
        empty.clear();
        System.out.println(empty + " " + xs);
    }
}
