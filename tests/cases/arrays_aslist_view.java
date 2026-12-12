import java.util.*;

public class Main {
    public static void main(String[] args) {
        String[] names = {"b", "a", "c"};
        List<String> view = Arrays.asList(names);
        view.set(0, "z");
        names[1] = "y";
        System.out.println(view + " " + Arrays.toString(names));
        Collections.sort(view);
        System.out.println(Arrays.toString(names));
        Collections.reverse(view);
        Collections.swap(view, 0, 1);
        System.out.println(String.join(",", names) + " " + view.indexOf("z") + " " + view.get(2));
        for (String s : view) {
            System.out.print(s);
        }
        System.out.println();
        List<Integer> xs = Arrays.asList(3, 1, 2);
        xs.replaceAll(x -> x * 10);
        xs.sort(null);
        System.out.println(xs + " " + xs.size() + " " + xs.contains(10));
        System.out.println((xs instanceof ArrayList) + " " + (xs instanceof List) + " " + xs.equals(List.of(10, 20, 30)));
        List<Integer> copy = new ArrayList<>(Arrays.asList(5, 6));
        copy.add(7);
        System.out.println(copy);
        int[] prim = {1, 2};
        List<int[]> one = Arrays.asList(prim);
        System.out.println(one.size() + " " + one.get(0)[1]);
        System.out.println(Arrays.asList().size());
        System.out.println(view.stream().filter(s -> !s.equals("y")).count());
    }
}
