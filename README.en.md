# JavaVisualizer

<!-- 反映済み: ADR-039 -->

> 🚀 **[Live Demo](https://tntetsu.github.io/JavaVisualizer/)** — hosted on GitHub Pages

> [日本語の README](README.md)

> 📖 **[User manual](https://tntetsu.github.io/JavaVisualizer/manual.en.html)** — also available from the “?” button at the top right of the app

An educational web application that visualizes how a Java program runs, step by step.

It uses the same screen and the same **12 visualization views** as [JSVisualizer](https://github.com/tntetsu/JSVisualizer) (JavaScript) and [PyVisualizer](https://github.com/tntetsu/PyVisualizer) (Python), and lets you step through Java programs by expression, statement, and method call.

![JavaVisualizer running a program](manual/en/screen-run.png)

Just open it in a browser (no Java installation needed). All code runs inside your browser and is never sent to a server.

---

## Features

### An interpreter written for Java

Programs run on a Java interpreter built into JavaVisualizer (written in JavaScript); Java is not translated into JavaScript. `int` overflow (`Integer.MAX_VALUE + 1`), integer division (`7 / 2` is `3`), `char` arithmetic, `==` versus `equals` (including shared string literals), overloading, inheritance and overriding, and exceptions all behave as in real Java.

Correctness is checked by running the same programs on real Java (OpenJDK 21) and comparing the results (see [Tests](#tests)).

### Compile errors before running

As in real Java, the whole program is checked before it runs, catching mistakes common in introductory courses (mismatched types, undeclared variables, variables used before they have a value, a missing `return`, unreachable statements, checked exceptions, assigning to `final`, a missing `import`, etc.). Japanese messages explain the mistake for beginners; English messages are the same as `javac`.

### Java-specific display

- Variables are shown with their types, such as `int x = 3`
- The Memory view places arrays, objects and `String`s on the heap with arrows for references (two strings for which `s1 == s2` is `true` point to the same box)
- `static` fields appear under “static”
- A `NullPointerException` names what was `null` (`Cannot read field "value" because "n.next" is null`)
- Values read by `Scanner` are written in the input box below the source

### Stepping and views

Stepping (four granularities — Expr, Human, Stmt, Func — forward and backward) and the 12 views are shared with JSVisualizer. See the [manual](https://tntetsu.github.io/JavaVisualizer/manual.en.html) for details.

## Supported Java

`int`, `long`, `double`, `char`, `boolean`, `String`, arrays (one- and two-dimensional); `if`, `while`, `do`/`while`, `for`, enhanced `for`, `switch` (including `switch` expressions, type patterns such as `case Integer i when i > 10 ->`, and `case null`), labeled `break` and `continue` (`break outer;`); methods (`static`, instance, recursion, overloading, variable-arity parameters `int... xs`); classes (fields, constructors, initializer blocks (`static { ... }` and `{ ... }`), inheritance, `super`, abstract classes, interfaces, `enum`, `record`, implementing `Iterable`/`Iterator` to loop with the enhanced `for`, anonymous classes such as `new Comparator<String>() { ... }` and `new ArrayList<>() {{ add(1); }}`, classes and records declared inside a method, checking of `@Override`, `getClass()` and class literals such as `Dog.class` with `getName()`/`getSimpleName()`, `Objects.hash`/`Objects.equals`); exceptions (`try`/`catch`/`finally`, try-with-resources, `throw`, your own exceptions); `System.out.println`, `printf`, the main `String` methods, `Math` (also with `import static`), `Integer.parseInt`, `BigInteger` (shown as a plain number), dates and times (`LocalDate`, `LocalTime`, `LocalDateTime`, `Period`, `Duration`, `DayOfWeek`, `ChronoUnit`, `DateTimeFormatter`), `Arrays` (`Arrays.asList` is a view of the array, as in real Java; also `Arrays.deepToString`), `Scanner`, `Random` (with a seed, the same sequence as real Java; also `Collections.shuffle`); `ArrayList`, `HashMap`, `HashSet` (and `TreeMap`, `LinkedHashMap`, `AbstractMap.SimpleEntry`, etc., with the same `HashMap` iteration order as real Java), `Iterator`, queues and stacks (`ArrayDeque`, `LinkedList`, `Stack`, `PriorityQueue`, in the same order as the real `println`), `StringBuilder`, wrapper types and generic types; your own generic classes, methods and interfaces, and extending or implementing them (`class Box<T>`, `interface Transformer<A, B>`, `class IntBox implements Box<Integer>`; wildcards `List<? extends Number>`, `List<?>`, `List<? super Integer>` and `Number`, `static <T extends Comparable<T>> T max(T a, T b)`; the call stack shows the type arguments chosen for each call, such as `<Integer>max`); lambda expressions and method references (also casts such as `(Runnable) () -> ...`, and lambdas for `Iterable` in the enhanced `for`; `forEach`, `sort`, `merge`, `Comparator`, `java.util.function`); streams (`filter`, `map`, `flatMap`, `collect`, `Collectors`, `IntStream`; elements flow one at a time as in real Java) and `Optional`; threads (`Thread`, `extends Thread`, `join`, `Thread.sleep`, `synchronized`, `AtomicInteger`, `ExecutorService` and `Future`, `wait`/`notify`, `CountDownLatch`, `ReentrantLock`, `ConcurrentHashMap`; threads switch only where one stops, so they always run in the same order, and unsynchronized reads and writes get a data race candidate mark; [ADR-023](docs/adr/ADR-023-threads.md)).

Not yet supported: `float`, record patterns (`case Point(int x, int y)`), `sealed`, generic `record`s, some stream operations (such as `parallelStream`), non-`static` inner classes, classes that override methods of `ArrayList` and other collections, `Semaphore`, `CompletableFuture`, file I/O.

## Using it as a library (java-interpreter)

The same engine as the screen is also distributed as a standalone Java interpreter (0.x; the trace format may change). It runs Java in the browser alone and returns the execution process (the trace) at the granularity of each expression evaluation, so you can build it into your own visualizations, automatic grading, or learning-log analysis.

```js
import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-0.1.22.js';

const result = run(`public class Main {
    public static void main(String[] args) {
        System.out.println(10 / 0);
    }
}`);
result.status;   // 'runtime-error' (does not throw on Java errors; returns the status and error)
result.error;    // { type: 'java.lang.ArithmeticException', message: '/ by zero', line: 3, column: 28 }
result.trace;    // array of events (start and end of each evaluation, each with a snapshot of the variables)

const dbg = createDebugger(result);   // human-sized stepping, the same as the screen
```

There is also a Node CLI (`node java-interpreter-cli-0.1.22.mjs Main.java --trace out.json`). See [docs/library.en.md](docs/library.en.md) for the API, the trace format, the JSON form of values, Known Limitations, and versioning; [lib/example.html](lib/example.html) is a minimal example.

## Running locally

The shared core (the `feature/interp-core` branch of JSInterpreter) and the frontend (the `feature/multilang` branch of JSVisualizer) must be checked out as sibling directories.

```bash
git -C ../JSInterpreter worktree add ../JSInterpreter-core feature/interp-core
git -C ../JSVisualizer worktree add ../JSVisualizer-multilang feature/multilang
npm install
node scripts/build.mjs --serve   # http://127.0.0.1:8124/
```

## Tests

```bash
npm test           # requires Node 22+ and Java (JDK 21); about two minutes
npm run coverage   # the same tests, measuring which lines and branches of src/ are run
npm run coverage:check   # lists lines no test runs that have no reason recorded in tests/coverage-allowlist.json
npm run test:dom   # screen regression test: compares every view of every sample between the last commit and the working tree (about five minutes)
```

| Test | What it checks |
|---|---|
| `tests/oracle.test.js` | Output, exceptions, and compile errors (line and `javac` message) against real Java (`java Main.java`) |
| `tests/line-state.test.js` | The sequence of variable-state changes, stepping real Java with JDI (`tests/tools/TraceStates.java`) |
| `tests/format.test.js` | `Double.toString` and `printf` formatting on about 10,000 values |
| `tests/npe.test.js` | Detailed `NullPointerException` messages against real Java compiled with `-g` |
| `tests/messages-en.test.js` | No Japanese left in English error messages |
| `tests/adr-examples.test.js` | User-visible examples from the design decisions (ADRs) |
| `tests/library.test.js` | Imports the standalone interpreter in Node and the browser and checks the promised API, the JSON form of values, the CLI, and the Known Limitations examples |
| `scripts/capture-dom.mjs` (`npm run test:dom`) | The screen (view HTML, code display, step display) does not change between before and after a change. Coordinates of arrows and diagrams, which depend on fonts, are ignored |

## Documents

- The interpreter on its own (library and CLI): [docs/library.en.md](docs/library.en.md) (in English)

## License

[MIT](LICENSE)
