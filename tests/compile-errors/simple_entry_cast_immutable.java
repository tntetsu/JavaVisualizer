import java.util.*;
public class Main {
    public static void main(String[] args) {
        AbstractMap.SimpleEntry<String, Integer> a = new AbstractMap.SimpleEntry<>("a", 1);
        AbstractMap.SimpleImmutableEntry<String, Integer> g = new AbstractMap.SimpleImmutableEntry<>("a", 1);
        Map.Entry<String, Integer> f = Map.entry("a", 1);
        AbstractMap.SimpleEntry<String, Integer> h = (AbstractMap.SimpleEntry<String, Integer>) g;
    }
}
