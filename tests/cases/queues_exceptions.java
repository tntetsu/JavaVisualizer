import java.util.*;

// キュー・スタックの例外の種類と文面（ADR-019）
public class Main {
    interface Action { void run(); }

    static void attempt(String label, Action a) {
        try {
            a.run();
            System.out.println(label + " ok");
        } catch (RuntimeException e) {
            System.out.println(label + " " + e);
        }
    }

    static class P { int v; P(int v) { this.v = v; } }

    public static void main(String[] args) {
        LinkedList<Integer> ll = new LinkedList<>(List.of(1, 2, 3));
        Stack<Integer> st = new Stack<>();
        st.push(1);
        st.push(2);
        ArrayDeque<Integer> dq = new ArrayDeque<>();
        PriorityQueue<Integer> pq = new PriorityQueue<>();
        attempt("ll.get(5)", () -> ll.get(5));
        attempt("ll.get(-1)", () -> ll.get(-1));
        attempt("ll.set(3)", () -> ll.set(3, 0));
        attempt("ll.remove(7)", () -> ll.remove(7));
        attempt("ll.add(9,0)", () -> ll.add(9, 0));
        attempt("st.get(5)", () -> st.get(5));
        attempt("st.get(-1)", () -> st.get(-1));
        attempt("st.set(2)", () -> st.set(2, 0));
        attempt("st.remove(4)", () -> st.remove(4));
        attempt("new Stack().peek()", () -> new Stack<Integer>().peek());
        attempt("dq.pop()", () -> dq.pop());
        attempt("dq.removeLast()", () -> dq.removeLast());
        attempt("dq.getLast()", () -> dq.getLast());
        attempt("dq.element()", () -> dq.element());
        attempt("dq.addLast(null)", () -> dq.addLast(null));
        attempt("dq.offerFirst(null)", () -> dq.offerFirst(null));
        attempt("pq.element()", () -> pq.element());
        attempt("pq.offer(null)", () -> pq.offer(null));
        attempt("new PQ(0)", () -> new PriorityQueue<Integer>(0));
        attempt("ll.removeFirst()", () -> new LinkedList<Integer>().removeFirst());
        attempt("ll.getLast()", () -> new LinkedList<Integer>().getLast());
        attempt("ll.pop()", () -> new LinkedList<Integer>().pop());
        attempt("ll.remove()", () -> new LinkedList<Integer>().remove());
        attempt("ll.peekLast()", () -> System.out.print(new LinkedList<Integer>().peekLast() + " "));
        attempt("pq.addAll(self)", () -> pq.addAll(pq));
        ll.add(null);
        System.out.println(ll + " " + ll.contains(null) + " " + dq.contains(null) + " " + dq.remove(null));
        PriorityQueue<P> ps = new PriorityQueue<>();
        try {
            ps.add(new P(1));
        } catch (ClassCastException e) {
            System.out.println("ClassCastException " + ps.size());
        }
        Stack<Integer> big = new Stack<>();
        for (int i = 0; i < 25; i++) big.push(i);
        attempt("big.get(-2)", () -> big.get(-2));
        int n = st.pop() + st.pop();
        System.out.println(n);
    }
}
