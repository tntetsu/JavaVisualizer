import java.util.*;

public class Main {
    static int counter = 0;
    static int[] shared = {0, 0};

    static class Box {
        int v;
        List<Integer> items = new ArrayList<>();
        Box(int v) { this.v = v; }
    }

    // 上のクラスのコンストラクタが this を外に渡した後で、下のクラスのフィールドの初期化子が書き換える
    static class Base {
        Base(List<Base> registry) { registry.add(this); }
    }

    static class Derived extends Base {
        int x = 5;
        Derived(List<Base> registry) { super(registry); }
    }

    static void make(int k, List<Base> registry) {
        if (k == 0) {
            new Derived(registry);
            return;
        }
        make(k - 1, registry);
    }

    static class Holder {
        Box box;
        Holder(Box b) { b.v += 100; this.box = b; }
    }

    // 深い所から、外側のフレームの配列・オブジェクト・コレクションを書き換える
    static void deep(int k, int[] arr, Box box, List<String> list, Map<String, Integer> map, StringBuilder sb, Map.Entry<String, Integer> entry) {
        if (k == 0) {
            arr[0] = 50;
            box.v = 7;
            box.items.add(3);
            list.add("z");
            list.set(0, "first");
            list.remove("b");
            map.put("b", 2);
            map.merge("a", 10, Integer::sum);
            map.computeIfAbsent("c", key -> 3);
            sb.append("!");
            entry.setValue(99);
            Arrays.fill(shared, 4);
            counter++;
            new Holder(box);
            list.sort((x, y) -> y.compareTo(x));
            Collections.sort(box.items, (x, y) -> y - x);
            list.removeIf(s -> s.equals("z"));
            Arrays.sort(arr);
            list.forEach(s -> box.items.add(s.length()));
            box.items.replaceAll(x -> x * 2);
            map.replaceAll((key, val) -> val + 1);
            return;
        }
        int local = k;
        deep(k - 1, arr, box, list, map, sb, entry);
        local++;
    }

    // try の中で、深い所で書き換えてから例外を投げる（トレースの末尾が切り詰められる）
    static void thrower(int k, int[] arr) {
        if (k == 0) {
            arr[1] = 77;
            throw new IllegalStateException("x");
        }
        thrower(k - 1, arr);
    }

    static void middle(int[] arr) {
        try {
            thrower(3, arr);
        } catch (IllegalStateException e) {
            arr[0] = arr[0] + 1;
        }
        int after = arr[1];
    }

    public static void main(String[] args) {
        int[] arr = {3, 1, 2};
        Box box = new Box(1);
        box.items.add(5);
        List<String> list = new ArrayList<>(List.of("a", "b", "c"));
        Map<String, Integer> map = new HashMap<>();
        map.put("a", 1);
        StringBuilder sb = new StringBuilder("hi");
        Map.Entry<String, Integer> entry = null;
        for (Map.Entry<String, Integer> e : map.entrySet()) entry = e;
        deep(3, arr, box, list, map, sb, entry);
        middle(arr);
        List<Base> registry = new ArrayList<>();
        make(2, registry);
        System.out.println(Arrays.toString(arr) + " " + box.v + " " + box.items + " " + list + " " + map + " " + sb + " " + counter + " " + Arrays.toString(shared) + " " + ((Derived) registry.get(0)).x);
    }
}
