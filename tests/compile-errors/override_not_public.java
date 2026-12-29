import java.util.*;

public class Main {
    static class ByLen implements Comparator<String> {
        int compare(String a, String b) { return a.length() - b.length(); }
    }
    public static void main(String[] args) {
        System.out.println(new ByLen().compare("a", "bb"));
    }
}
