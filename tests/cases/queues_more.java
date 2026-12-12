import java.util.*;
import java.util.function.Supplier;

// キュー・スタックの、ほかのテストで通らない形（ADR-019）
public class Main {
    public static void main(String[] args) {
        Supplier<Deque<Integer>> make = ArrayDeque::new;
        Deque<Integer> d = make.get();
        d.push(4);
        Supplier<Queue<String>> makePq = PriorityQueue::new;
        Queue<String> words = makePq.get();
        words.add("b");
        words.add("a");
        System.out.println(d + " " + words);
        // removeIf・removeAll・retainAll・containsAll
        PriorityQueue<Integer> pq = new PriorityQueue<>(List.of(5, 9, 2, 7, 1, 8, 3));
        pq.removeIf(x -> x % 3 == 0);
        System.out.println(pq);
        Collection<Integer> c = pq;
        System.out.println(c.containsAll(List.of(1, 2)) + " " + c.containsAll(List.of(1, 4)));
        System.out.println(c.removeAll(List.of(2, 7, 100)) + " " + pq + " " + c.removeAll(List.of(100)));
        Collection<Integer> dc = new ArrayDeque<>(List.of(1, 2, 3, 4, 5));
        System.out.println(dc.retainAll(List.of(2, 4, 6)) + " " + dc + " " + dc.retainAll(List.of(2, 4)));
        // PriorityQueue のイテレーターの remove で、最後の要素が前へ上がる形（本物の forgetMeNot）
        PriorityQueue<Integer> h = new PriorityQueue<>();
        for (int x : new int[]{0, 10, 1, 11, 12, 2, 3}) h.add(x);
        System.out.println(h);
        Iterator<Integer> it = h.iterator();
        StringBuilder seen = new StringBuilder();
        while (it.hasNext()) {
            int x = it.next();
            seen.append(x).append(' ');
            if (x == 11 || x == 3) it.remove();
        }
        System.out.println(seen + "-> " + h);
        try {
            it.next();
        } catch (NoSuchElementException e) {
            System.out.println(e);
        }
        Iterator<Integer> it2 = h.iterator();
        it2.next();
        it2.remove();
        try {
            it2.remove();
        } catch (IllegalStateException e) {
            System.out.println(e + " " + h);
        }
    }
}
