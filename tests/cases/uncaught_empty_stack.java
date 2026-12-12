import java.util.*;

// 空のスタックから pop すると EmptyStackException（ADR-019）
public class Main {
    public static void main(String[] args) {
        Stack<String> s = new Stack<>();
        s.push("a");
        System.out.println(s.pop());
        System.out.println(s.pop());
    }
}
