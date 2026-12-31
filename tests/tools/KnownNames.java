import java.lang.reflect.*;
import java.net.URI;
import java.nio.file.*;
import java.util.*;
import java.util.stream.*;

/**
 * 本物の JDK から、公開のクラスの名前と、エンジンが持つクラスの公開のメソッド・フィールドの名前を集める（src/engine/known-names.js の元。ADR-034）
 *   java tests/tools/KnownNames.java クラスの完全な名前…
 * 出力：「P パッケージ 名前,名前…」と「M 短い名前 メソッド,メソッド…」と「F 短い名前 フィールド…」の行と、
 *       「A 型パラメータの数 名前,名前…」（総称のクラス。同じ名前で数が違うものがあれば、数のかわりに x）
 */
public class KnownNames {
    static final String[] PACKAGES = {
        "java.lang", "java.util", "java.util.function", "java.util.stream", "java.util.concurrent", "java.util.concurrent.atomic", "java.util.concurrent.locks",
        "java.util.regex", "java.io", "java.nio.file", "java.nio.charset", "java.math", "java.text", "java.time", "java.time.format", "java.time.temporal",
        "java.net", "java.net.http", "java.security", "java.lang.reflect", "java.lang.annotation",
    };
    public static void main(String[] args) throws Exception {
        FileSystem jrt = FileSystems.getFileSystem(URI.create("jrt:/"));
        TreeMap<String, TreeSet<Integer>> arity = new TreeMap<>();
        // 外側のクラスの名前を付けて書く、クラスの中のクラス（エンジンが持つもの）
        for (Class<?> c : List.of(Map.Entry.class, AbstractMap.SimpleEntry.class, AbstractMap.SimpleImmutableEntry.class)) arity.computeIfAbsent(c.getSimpleName(), k -> new TreeSet<>()).add(c.getTypeParameters().length);
        for (String p : PACKAGES) {
            TreeSet<String> names = new TreeSet<>();
            for (String module : List.of("java.base", "java.net.http")) {
                Path dir = jrt.getPath("/modules/" + module + "/" + p.replace('.', '/'));
                if (!Files.isDirectory(dir)) continue;
                try (Stream<Path> files = Files.list(dir)) {
                    for (Path f : files.toList()) {
                        String n = f.getFileName().toString();
                        if (!n.endsWith(".class") || n.contains("$") || n.contains("-")) continue;
                        Class<?> c = Class.forName(p + "." + n.substring(0, n.length() - 6), false, ClassLoader.getSystemClassLoader());
                        if (!Modifier.isPublic(c.getModifiers())) continue;
                        names.add(c.getSimpleName());
                        arity.computeIfAbsent(c.getSimpleName(), k -> new TreeSet<>()).add(c.getTypeParameters().length);
                    }
                }
            }
            System.out.println("P " + p + " " + String.join(",", names));
        }
        TreeMap<String, TreeSet<String>> byCount = new TreeMap<>();
        arity.forEach((name, counts) -> {
            if (counts.size() == 1 && counts.first() == 0) return;
            byCount.computeIfAbsent(counts.size() == 1 ? String.valueOf(counts.first()) : "x", k -> new TreeSet<>()).add(name);
        });
        byCount.forEach((count, names) -> System.out.println("A " + count + " " + String.join(",", names)));
        for (String a : args) {
            Class<?> c = Class.forName(a);
            TreeSet<String> ms = new TreeSet<>(), fs = new TreeSet<>();
            for (Method m : c.getMethods()) if (m.getDeclaringClass() != Object.class || !c.isInterface()) ms.add(m.getName());
            for (Field f : c.getFields()) fs.add(f.getName());
            if (c != Object.class) for (Method m : Object.class.getMethods()) ms.remove(m.getName());
            System.out.println("M " + c.getSimpleName() + " " + String.join(",", ms));
            if (!fs.isEmpty()) System.out.println("F " + c.getSimpleName() + " " + String.join(",", fs));
        }
    }
}
