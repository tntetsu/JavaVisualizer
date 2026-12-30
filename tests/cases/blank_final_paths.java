// 初期化子のない final の変数に、分かれ道ごとに 1 回ずつ値を入れる。default で例外を投げる switch の後で変数を使う（台帳 XR-082）
public class Main {
    static int pick(int k) {
        int t;
        switch (k) {
            case 0: t = 10; break;
            case 1: t = 11; break;
            default: throw new IllegalArgumentException("k=" + k);
        }
        return t;
    }

    static String arrow(int k) {
        String s;
        switch (k) {
            case 0 -> s = "zero";
            case 1 -> { s = "one"; }
            default -> throw new IllegalArgumentException("k=" + k);
        }
        return s;
    }

    static int byIf(int n) {
        final int u;
        if (n > 0) u = 1; else u = 2;
        return u;
    }

    static int bySwitch(int n) {
        final int u;
        switch (n) {
            case 0: u = 5; break;
            default: u = 6;
        }
        return u;
    }

    static int byLoop(int n) {
        final int u;
        while (true) {
            if (n > 3) { u = n; break; }
            n++;
        }
        for (int i = 0; i < 2; i++) {
            final int w;
            w = i + u;
            n += w;
        }
        return u + n;
    }

    static int byTry(String text) {
        final int u;
        try {
            Integer.parseInt(text);
        } finally {
            u = text.length();
        }
        final int v;
        v = text.isEmpty() ? (u + 1) : (u + 2);
        return u * 10 + v;
    }

    public static void main(String[] args) {
        System.out.println(pick(0) + " " + pick(1));
        try {
            pick(2);
        } catch (IllegalArgumentException e) {
            System.out.println(e.getMessage());
        }
        System.out.println(arrow(0) + " " + arrow(1));
        System.out.println(byIf(1) + " " + byIf(-1) + " " + bySwitch(0) + " " + bySwitch(9));
        System.out.println(byLoop(0) + " " + byTry("12"));
        final int u;
        u = args.length + 3;
        Runnable r = () -> System.out.println(u);
        r.run();
    }
}
