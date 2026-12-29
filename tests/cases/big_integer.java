import java.math.BigInteger;
import java.util.*;

public class Main {
    static BigInteger factorial(int n) {
        BigInteger r = BigInteger.ONE;
        for (int i = 2; i <= n; i++) {
            r = r.multiply(BigInteger.valueOf(i));
        }
        return r;
    }

    static BigInteger fib(int n) {
        BigInteger a = BigInteger.ZERO, b = BigInteger.ONE;
        while (n-- > 0) {
            BigInteger t = a.add(b);
            a = b;
            b = t;
        }
        return a;
    }

    static class Account {
        BigInteger total = BigInteger.ZERO;
        void add(long n) { total = total.add(BigInteger.valueOf(n)); }
    }

    static <T extends Comparable<T>> T largest(List<T> xs) {
        T best = xs.get(0);
        for (T x : xs) {
            if (x.compareTo(best) > 0) {
                best = x;
            }
        }
        return best;
    }

    public static void main(String[] args) {
        System.out.println(factorial(30));
        System.out.println(fib(100));
        BigInteger a = new BigInteger("123456789012345678901234567890");
        BigInteger b = new BigInteger("-987654321");
        System.out.println(a.add(b) + " " + a.subtract(b) + " " + a.multiply(b));
        System.out.println(a.divide(b) + " " + a.remainder(b) + " " + b.mod(BigInteger.TEN) + " " + b.negate().abs());
        System.out.println(Arrays.toString(a.divideAndRemainder(b)));
        System.out.println(BigInteger.TWO.pow(100) + " " + BigInteger.valueOf(3).modPow(a, BigInteger.valueOf(1000007)));
        System.out.println(BigInteger.valueOf(3).modInverse(BigInteger.valueOf(11)) + " " + BigInteger.valueOf(48).gcd(BigInteger.valueOf(-36)));
        System.out.println(a.compareTo(b) + " " + a.equals(new BigInteger("123456789012345678901234567890")) + " " + a.signum() + b.signum());
        System.out.println(a.hashCode() + " " + b.hashCode() + " " + BigInteger.ZERO.hashCode());
        System.out.println(a.intValue() + " " + a.longValue() + " " + a.doubleValue() + " " + a.bitLength() + " " + b.bitLength());
        System.out.println(a.toString(16) + " " + new BigInteger("ff", 16) + " " + new BigInteger("+7") + " " + a.toString().length());
        System.out.println(a.max(b) + " " + a.min(b) + " " + a.sqrt());
        System.out.println(BigInteger.valueOf(97).isProbablePrime(10) + " " + BigInteger.valueOf(91).isProbablePrime(10) + " " + BigInteger.valueOf(100).nextProbablePrime());
        System.out.println(b.shiftLeft(5) + " " + b.shiftRight(3) + " " + b.and(a) + " " + b.or(a) + " " + b.xor(a) + " " + b.not() + " " + b.testBit(3) + b.bitCount());
        System.out.println(BigInteger.valueOf(5) == BigInteger.valueOf(5));
        System.out.println(BigInteger.valueOf(500) == BigInteger.valueOf(500));
        System.out.println(BigInteger.valueOf(500).equals(BigInteger.valueOf(500)));
        System.out.printf("%d|%,d|%30d|%x|%s%n", a, a, b, a, b);
        System.out.println(String.format("%05d", BigInteger.valueOf(-42)));

        List<BigInteger> xs = new ArrayList<>(List.of(a, b, BigInteger.TEN));
        Collections.sort(xs);
        System.out.println(xs + " " + largest(xs) + " " + xs.contains(BigInteger.valueOf(10)));
        Map<BigInteger, String> m = new HashMap<>();
        m.put(BigInteger.valueOf(1000), "k");
        m.put(a, "a");
        System.out.println(m.get(new BigInteger("1000")) + " " + m);
        BigInteger sum = xs.stream().reduce(BigInteger.ZERO, BigInteger::add);
        System.out.println(sum);
        BigInteger[] table = new BigInteger[3];
        table[0] = BigInteger.ONE;
        for (int i = 1; i < table.length; i++) {
            table[i] = table[i - 1].multiply(BigInteger.valueOf(1000000007L));
        }
        System.out.println(Arrays.toString(table));
        Arrays.sort(table, Comparator.reverseOrder());
        System.out.println(table[0]);
        Object o = a;
        Number num = b;
        if (o instanceof BigInteger v) {
            System.out.println(v.add(BigInteger.ONE) + " " + num.longValue());
        }
        System.out.println(a.getClass().getName() + " " + a.getClass().getSimpleName());
        Account acc = new Account();
        acc.add(Long.MAX_VALUE);
        acc.add(1);
        System.out.println(acc.total);
        try {
            acc.total.longValueExact();
        } catch (ArithmeticException e) {
            System.out.println(e.getMessage());
        }
        try {
            a.divide(BigInteger.ZERO);
        } catch (ArithmeticException e) {
            System.out.println(e.getMessage());
        }
        for (String s : new String[] { "12x", "", "-", "1-2", "1.5", "0x10", " 5", "123456789012x", "x23456789012" }) {
            try {
                System.out.println(new BigInteger(s));
            } catch (NumberFormatException e) {
                System.out.println(e.getMessage());
            }
        }
    }
}
