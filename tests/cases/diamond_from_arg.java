import java.util.*;

public class Main {
    public static void main(String[] args) {
        // 代入先の型がないところの <> は、引数のコレクションの型から決まる
        int first = new ArrayList<>(List.of(1, 2, 3)).get(0) + 10;
        System.out.println(first);
        var copy = new ArrayList<>(List.of("b", "a"));
        copy.add("c");
        String s = copy.get(2);
        System.out.println(copy + " " + s.length());
        var set = new TreeSet<>(copy);
        System.out.println(set.first().toUpperCase());
        var m = new HashMap<>(Map.of("x", 1));
        int v = m.get("x") * 2;
        System.out.println(v);
        List<Object> nums = new ArrayList<>(List.of(1, 2));
        nums.add("x");
        System.out.println(nums);
    }
}
