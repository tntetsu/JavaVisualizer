import java.util.*;
public class Main {
    public static void main(String[] args) {
        AbstractMap.SimpleEntry<String, Integer> a = new AbstractMap.SimpleEntry<>("a", 1);
        SimpleEntry<String, Integer> b = a;
        System.out.println(b);
    }
}
