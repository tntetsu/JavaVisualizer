public class Main {
    static class BankException extends RuntimeException {
        BankException(String message) {
            super(message);
        }
    }

    static class Account {
    }

    public static void main(String[] args) {
        try {
            throw new BankException("caught");
        } catch (BankException e) {
            System.out.println(e);
        }
        String s = "" + new Account();
        System.out.println(s.substring(0, s.indexOf('@')));
        throw new BankException("not enough money");
    }
}
