// ADR-023 段階 2：static メソッドの中の wait() は this がないので呼べない
public class Main {
    public static void main(String[] args) throws InterruptedException {
        wait();
    }
}
