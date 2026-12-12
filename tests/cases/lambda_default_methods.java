public class Main {
    interface Plain {
        int f(int x);

        default int g(int x) {
            int y = f(x);
            return h(y) + this.f(1);
        }

        default int h(int v) {
            return v + 1;
        }
    }

    public static void main(String[] args) {
        Plain p = x -> x * 2;
        int r = p.g(5);
        System.out.println(r);
        Plain q = x -> x - 1;
        System.out.println(q.h(q.g(3)));
    }
}
