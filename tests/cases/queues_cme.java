import java.util.*;

// 拡張 for の途中で中身を変えたときの振る舞い（種類ごとに本物と同じか。ADR-019）
public class Main {
    static void run(String name, Collection<Integer> c, int mode) {
        c.addAll(List.of(1, 2, 3));
        StringBuilder sb = new StringBuilder();
        try {
            for (int x : c) {
                sb.append(x);
                if (x == (mode == 2 ? 2 : 1)) {
                    if (mode == 0) c.add(9);
                    else c.remove(x);
                }
            }
            System.out.println(name + mode + " ok " + sb + " " + c);
        } catch (ConcurrentModificationException e) {
            System.out.println(name + mode + " " + e + " " + sb + " " + c);
        }
    }

    public static void main(String[] args) {
        for (int m = 0; m < 3; m++) {
            run("LinkedList", new LinkedList<>(), m);
            run("Stack", new Stack<>(), m);
            run("ArrayDeque", new ArrayDeque<>(), m);
            run("PriorityQueue", new PriorityQueue<>(), m);
        }
        // イテレーターの remove（本物の各クラスのイテレーター）
        PriorityQueue<Integer> pq = new PriorityQueue<>(List.of(5, 1, 4, 2, 3, 8, 0));
        Iterator<Integer> it = pq.iterator();
        StringBuilder seen = new StringBuilder();
        while (it.hasNext()) {
            int x = it.next();
            seen.append(x).append(' ');
            if (x % 2 == 0) it.remove();
        }
        System.out.println(seen + "-> " + pq);
        ArrayDeque<Integer> dq = new ArrayDeque<>(List.of(1, 2, 3, 4, 5));
        Iterator<Integer> it2 = dq.iterator();
        while (it2.hasNext()) if (it2.next() % 2 == 1) it2.remove();
        System.out.println(dq);
        LinkedList<Integer> ll = new LinkedList<>(List.of(1, 2, 3, 4));
        Iterator<Integer> it3 = ll.iterator();
        while (it3.hasNext()) if (it3.next() > 2) it3.remove();
        System.out.println(ll);
        Stack<Integer> st = new Stack<>();
        st.addAll(List.of(1, 2, 3, 4));
        Iterator<Integer> it4 = st.iterator();
        while (it4.hasNext()) if (it4.next() < 3) it4.remove();
        System.out.println(st);
        try {
            Iterator<Integer> it5 = ll.iterator();
            it5.remove();
        } catch (IllegalStateException e) {
            System.out.println(e);
        }
        // forEach の途中で変える
        try {
            pq.forEach(x -> { if (x == 1) pq.add(7); });
        } catch (ConcurrentModificationException e) {
            System.out.println("forEach " + e + " " + pq);
        }
    }
}
