import java.util.*;

public class Main {
    public static void main(String[] args) {
        List<? extends Number> xs = new ArrayList<Integer>();
        xs.set(0, 1);
    }
}
