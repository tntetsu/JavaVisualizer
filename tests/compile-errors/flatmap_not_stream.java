import java.util.*;
import java.util.stream.*;

public class Main {
    public static void main(String[] args) {
        System.out.println(Stream.of(1, 2).flatMap(x -> x + 1).toList());
    }
}
