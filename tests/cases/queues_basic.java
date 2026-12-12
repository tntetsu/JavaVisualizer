import java.util.*;

// キュー・スタック・優先度つきキューのメソッドと表示（ADR-019）
public class Main {
    public static void main(String[] args) {
        Deque<Integer> stack = new ArrayDeque<>();
        stack.push(1);
        stack.push(2);
        stack.push(3);
        System.out.println(stack + " " + stack.peek() + " " + stack.pop() + " " + stack);
        Queue<String> q = new LinkedList<>();
        q.offer("a");
        q.add("b");
        q.offer("c");
        System.out.println(q.poll() + " " + q.peek() + " " + q.element() + " " + q + " " + q.size());
        Stack<Character> s = new Stack<>();
        s.push('x');
        s.push('y');
        char top = s.peek();
        System.out.println(s + " " + top + " " + s.search('x') + " " + s.search('z') + " " + s.empty() + " " + s.get(0));
        // ArrayDeque を両端から
        ArrayDeque<Integer> d = new ArrayDeque<>();
        for (int i = 0; i < 20; i++) {
            if (i % 3 == 0) d.addFirst(i);
            else d.addLast(i);
        }
        System.out.println(d + " " + d.size());
        System.out.println(d.pollFirst() + " " + d.pollLast() + " " + d.peekFirst() + " " + d.peekLast() + " " + d.getFirst() + " " + d.getLast());
        System.out.println(d.removeFirst() + " " + d.removeLast() + " " + d.offerFirst(100) + " " + d.offerLast(200) + " " + d);
        System.out.println(d.contains(100) + " " + d.contains(999) + " " + d.remove(100) + " " + d.remove(999) + " " + d);
        for (int i = 0; i < 30; i++) { d.addLast(d.pollFirst()); }
        System.out.println(d);
        d.clear();
        System.out.println(d + " " + d.isEmpty() + " " + d.pollFirst() + " " + d.peekLast());
        // LinkedList は List でもあり Deque でもある
        LinkedList<Integer> ll = new LinkedList<>(List.of(3, 1, 2));
        ll.addFirst(0);
        ll.addLast(9);
        ll.add(2, 7);
        ll.set(1, 5);
        Collections.sort(ll);
        System.out.println(ll + " " + ll.get(2) + " " + ll.indexOf(9) + " " + ll.getFirst() + " " + ll.getLast());
        ll.remove(Integer.valueOf(7));
        ll.remove(0);
        System.out.println(ll + " " + ll.pop() + " " + ll.pollLast() + " " + ll);
        List<Integer> asList = ll;
        System.out.println(asList.equals(List.of(2, 3, 5)) + " " + ll.equals(new ArrayList<>(List.of(2, 3, 5))));
        // PriorityQueue：ヒープの配列の順
        PriorityQueue<Integer> pq = new PriorityQueue<>();
        for (int x : new int[]{5, 1, 4, 2, 3, 0, 6}) pq.offer(x);
        System.out.println(pq + " " + pq.peek());
        StringBuilder sb = new StringBuilder();
        while (!pq.isEmpty()) sb.append(pq.poll()).append(' ');
        System.out.println(sb);
        PriorityQueue<Integer> maxq = new PriorityQueue<>(Collections.reverseOrder());
        maxq.addAll(List.of(5, 1, 4, 2, 3));
        System.out.println(maxq + " " + maxq.poll() + " " + maxq);
        PriorityQueue<String> byLen = new PriorityQueue<>(Comparator.comparing(String::length));
        byLen.add("ccc");
        byLen.add("a");
        byLen.add("bb");
        System.out.println(byLen + " " + byLen.remove("bb") + " " + byLen);
        PriorityQueue<Integer> heap = new PriorityQueue<>(List.of(9, 8, 7, 6, 5, 4, 3, 2, 1));
        System.out.println(heap);
        heap.remove(6);
        System.out.println(heap + " " + heap.contains(4));
        PriorityQueue<Integer> copy = new PriorityQueue<>(heap);
        PriorityQueue<Integer> cap = new PriorityQueue<>(20, (a, b) -> b - a);
        cap.addAll(copy);
        System.out.println(copy + " " + cap);
        TreeSet<Integer> ts = new TreeSet<>(Comparator.reverseOrder());
        ts.addAll(List.of(1, 3, 2));
        PriorityQueue<Integer> fromTree = new PriorityQueue<>(ts);
        fromTree.add(5);
        System.out.println(fromTree);
        // 合計・ストリーム・forEach
        ArrayDeque<Integer> nums = new ArrayDeque<>(List.of(4, 5, 6));
        int sum = 0;
        for (int x : nums) sum += x;
        System.out.println(sum + " " + nums.stream().mapToInt(x -> x).max().getAsInt());
        nums.forEach(x -> System.out.print(x + ";"));
        System.out.println();
        nums.removeIf(x -> x % 2 == 0);
        System.out.println(nums);
        // equals・hashCode（ArrayDeque・PriorityQueue は中身で比べない）
        System.out.println(new ArrayDeque<>(List.of(1)).equals(new ArrayDeque<>(List.of(1))) + " " + new LinkedList<>(List.of(1)).equals(new LinkedList<>(List.of(1))));
        System.out.println(new LinkedList<>(List.of(1, 2)).hashCode() + " " + new Stack<>().equals(new ArrayList<>()));
        Object o = stack;
        System.out.println((o instanceof Deque) + " " + (o instanceof Queue) + " " + (o instanceof List) + " " + (ll instanceof List) + " " + (o instanceof ArrayDeque));
        Queue<Integer> made = new ArrayDeque<>(5);
        made.add(1);
        System.out.println(made);
    }
}
