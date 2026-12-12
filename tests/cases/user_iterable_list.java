import java.util.*;
public class Main {
  static class Node<T> {
    T val;
    Node<T> next;
    Node(T val, Node<T> next) { this.val = val; this.next = next; }
  }
  static class MyList<T> implements Iterable<T> {
    Node<T> head;
    int size;
    void addFirst(T v) {
      head = new Node<>(v, head);
      size++;
    }
    public Iterator<T> iterator() {
      return new ListIt<>(head);
    }
  }
  static class ListIt<T> implements Iterator<T> {
    Node<T> cur;
    ListIt(Node<T> head) { cur = head; }
    public boolean hasNext() {
      return cur != null;
    }
    public T next() {
      if (cur == null) throw new NoSuchElementException("end");
      T v = cur.val;
      cur = cur.next;
      return v;
    }
  }
  static class Words implements Iterable<String> {
    List<String> ws = new ArrayList<>(List.of("a", "bb", "ccc"));
    public Iterator<String> iterator() {
      return ws.iterator();
    }
  }
  static int total(Iterable<Integer> xs) {
    int s = 0;
    for (int x : xs) {
      s += x;
    }
    return s;
  }
  public static void main(String[] args) {
    MyList<String> l = new MyList<>();
    l.addFirst("z");
    l.addFirst("y");
    l.addFirst("x");
    for (String s : l) {
      if (s.equals("z")) break;
      System.out.println(s);
    }
    for (var s : l) {
      for (String t : l) {
        System.out.print(s + t + " ");
      }
    }
    System.out.println();
    StringBuilder sb = new StringBuilder();
    l.forEach(sb::append);
    System.out.println(sb);
    for (String w : new Words()) System.out.println(w.length());
    MyList<Integer> nums = new MyList<>();
    nums.addFirst(3);
    nums.addFirst(4);
    System.out.println(total(nums) + " " + total(List.of(1, 2)) + " " + (nums instanceof Iterable) + " " + (l instanceof Iterable));
    Iterator<String> it = l.iterator();
    it.next(); it.next(); it.next();
    try {
      it.next();
    } catch (NoSuchElementException e) {
      System.out.println(e.getMessage());
    }
    Iterable<Integer> view = nums;
    for (Integer x : view) System.out.println(x);
    Iterator<Integer> vi = view.iterator();
    System.out.println(vi.next() + vi.next());
    view.forEach(x -> System.out.println(x * 10));
    Iterable<Integer> plain = new ArrayList<>(List.of(7, 8));
    plain.forEach(System.out::println);
  }
}
