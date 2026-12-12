// 生産者と消費者：棚（buffer）が満ちたら生産者が wait() で待ち、空なら消費者が待つ
// wait() は鍵を手放して眠り、notifyAll() で起きたら鍵を取り直してから続く
import java.util.*;

public class Main {
    static final int CAPACITY = 2;
    static final Queue<Integer> buffer = new LinkedList<>();
    static final Object LOCK = new Object();

    static void produce(int item) throws InterruptedException {
        synchronized (LOCK) {
            while (buffer.size() == CAPACITY) {
                LOCK.wait();               // 棚が満ちている：消費者が取るまで待つ
            }
            buffer.add(item);
            System.out.println("put  " + item + "  " + buffer);
            LOCK.notifyAll();              // 待っている消費者を起こす
        }
    }

    static int consume() throws InterruptedException {
        synchronized (LOCK) {
            while (buffer.isEmpty()) {
                LOCK.wait();               // 棚が空：生産者が置くまで待つ
            }
            int item = buffer.poll();
            System.out.println("take " + item + "  " + buffer);
            LOCK.notifyAll();              // 待っている生産者を起こす
            return item;
        }
    }

    public static void main(String[] args) throws InterruptedException {
        Thread producer = new Thread(() -> {
            try {
                for (int i = 1; i <= 4; i++) produce(i);
            } catch (InterruptedException e) {
                System.out.println("interrupted");
            }
        }, "producer");
        Thread consumer = new Thread(() -> {
            try {
                int sum = 0;
                for (int i = 0; i < 4; i++) {
                    sum += consume();
                    Thread.sleep(20);      // 取ったものを使う時間
                }
                System.out.println("sum = " + sum);
            } catch (InterruptedException e) {
                System.out.println("interrupted");
            }
        }, "consumer");
        producer.start();
        Thread.sleep(50);                  // 生産者が棚を満たして待つまで、消費者を動かさない
        consumer.start();
        producer.join();
        consumer.join();
    }
}
