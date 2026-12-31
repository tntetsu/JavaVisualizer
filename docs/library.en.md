# java-interpreter: the Java interpreter on its own (library and CLI)

> [日本語](library.md)

The engine of JavaVisualizer, distributed apart from the web page as a standalone Java interpreter ([ADR-017](adr/ADR-017-interpreter-library.md), in Japanese). It runs a Java program **in the browser alone** and returns how it ran (the trace) **at the level of each evaluated expression**. You can build it into your own visualizations, automated grading, or learning-log analysis.

- Tools that record a real JVM line by line need a server and cannot be embedded as a library. This one runs in the browser, records each expression, and reports compile errors with the same wording as `javac`
- It is the same engine as the JavaVisualizer page, checked by tests that compare output, exceptions and the sequence of variable states with real Java (OpenJDK 21). The stops of the "human" step are the same as on the page
- **In 0.x versions the trace format may change.** To reproduce research results, use a URL with a pinned version

## Usage

### Browser

One ES module with no other dependencies (the shared core and `@lezer/java` are bundled in).

```html
<script type="module">
  import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-0.1.23.js';

  const result = run(`public class Main {
    public static void main(String[] args) {
        int x = 1 + 2 * 3;
        System.out.println(x);
    }
}`);
  console.log(result.status);        // 'ok'
  console.log(result.output);        // ['7']
  console.log(result.trace.length);  // number of events, one per evaluation step
</script>
```

| URL | Contents |
|---|---|
| `https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter-X.Y.Z.js` | That version (never changes; use this for research) |
| `https://tntetsu.github.io/JavaVisualizer/lib/java-interpreter.js` | The latest released version (changes when a new version is released) |
| `https://tntetsu.github.io/JavaVisualizer/lib/example.html` | A minimal example (write code, run it, and list the trace; one HTML file) |

### Node

Download `java-interpreter-X.Y.Z.js` from [the GitHub Releases](https://github.com/tntetsu/JavaVisualizer/releases) and import it (not on npm yet; Node 22 or later).

```js
import { run } from './java-interpreter-0.1.23.js';
const { status, output, error } = run(source, { stdin: '3\n4\n' });
```

### CLI

`java-interpreter-cli-X.Y.Z.mjs` in the Release (one file with the library bundled in).

```bash
node java-interpreter-cli-0.1.23.mjs Main.java                  # print the output
node java-interpreter-cli-0.1.23.mjs Main.java input.txt        # Scanner reads input.txt (same as --stdin input.txt)
node java-interpreter-cli-0.1.23.mjs Main.java --trace out.json # write the trace as JSON (the traceToJSON form)
```

| Option | Meaning |
|---|---|
| `--stdin FILE` | The input file that Scanner reads (same as the second argument) |
| `--lang en\|ja` | Language of error messages (default `en`) |
| `--max-steps N` | Maximum number of recorded events (default 2,000,000) |
| `--trace FILE` | Write `{ version, status, output, error, trace }` as JSON |
| `--no-env` | With `--trace`, leave out the variables (`env`) and types (`types`) of each event |
| `--no-flows` | With `--trace`, leave out the snapshot of the threads (`flows`) of each event |
| `--version` | Print the version |

Without an input file, `Main.stdin` is read if it exists. The program's output goes to standard output; the line of an uncaught exception in another thread, errors and the number of events go to standard error. English errors have the same form as real Java (an exception is `Exception in thread "main" java.lang.ArithmeticException: / by zero` with the line number added; a syntax or compile error is `Main.java:3: error: ';' expected`). A deadlock and a pool that was never shut down have no real Java message (real Java just hangs), so they look like `Deadlock: deadlock: no thread can proceed (…) (line 8)`. The `--trace` file is `{ version, status, output, stderr, error, races, trace }`. Exit codes: 0 normal, 1 a Java error or the step limit, 2 a usage error. Inside the repository, `node scripts/run.mjs` is the same thing.

## API

Only the following exports are promised. Engine internals (the internal value representation, the AST, anything starting with `_`) are not.

| export | Description |
|---|---|
| `run(source, options?)` | Runs the program and returns the result. **Does not throw on Java errors (syntax, compile, exceptions)** |
| `createDebugger(result)` | Makes a stepping tool from a `run` result (also for a trace that stopped on an error) |
| `toJSON(value)` | Turns a trace value into a fixed JSON-ready form (see "JSON form of values" below) |
| `repr(value, result?)` | `String.valueOf(value)` (the same string as `println`). With `result`, user-defined `toString()` is called |
| `typeName(value)` | The runtime type name of a value (`int`, `String`, `int[]`, `ArrayList<Integer>`, `Node`) |
| `traceToJSON(trace, options?)` | Turns the whole trace into a JSON-ready form (for saving learning logs) |
| `VERSION` | The version (`'0.1.23'`) |
| `BUILD` | Build information `{ version, core, coreCommit, commit, source }` (shared core tag and commit, JavaVisualizer commit) |

### run(source, options?)

`source` is the contents of one file. The first class needs `public static void main(String[] args)` (the file name and class name need not match). Multiple files and resolving `package` are not supported (`import java.util.*;` and the like are accepted).

| Option | Default | Meaning |
|---|---|---|
| `maxSteps` | 100,000 | Maximum number of recorded events (a stopped trace has about that many, sometimes a few more). Beyond it, execution stops with `status: 'step-limit'` (guards against infinite loops) |
| `stdin` | `''` | The string that `Scanner(System.in)` reads (`NoSuchElementException` when it runs out). What is read does not appear in the output (the same as piping standard input to real Java) |
| `lang` | `'en'` | Language of error messages. `'en'` uses the same wording as `javac` and the JVM; `'ja'` gives explanations in Japanese for beginners |

The result `{ status, source, trace, output, stderr, consoleLogs, error, races }`:

| Field | Description |
|---|---|
| `status` | `'ok'`, `'syntax-error'` (syntax and compile errors), `'runtime-error'` (an uncaught exception), `'step-limit'`, or `'internal-error'` (an engine bug; please report it) |
| `trace` | The array of events (see "Trace format" below). On an error, the events up to the stop are returned. Empty for `syntax-error` |
| `output` | The lines of standard output (fragments from `System.out.print` are joined into lines) |
| `stderr` | The lines of standard error (since 0.1.3). For now, the line of an uncaught exception in a thread other than `main` (`Exception in thread "Thread-0" java.lang.RuntimeException: boom`; real Java writes it to standard error too. The stack trace lines that real Java writes after it are left out) |
| `consoleLogs` | Output fragments `{ atIndex, level, text, eol }`. `atIndex` is the index of the event that printed; `level` is `'log'` (standard output) or `'error'` (standard error); `eol: false` marks a fragment that ends mid-line |
| `error` | `null`, or `{ type, message, line, column }` (table below). `message` is the body only, without the type or line (the wording may change between versions) |
| `races` | Possible data races `[{ variable, write, loc, flow, prev: { write, loc, flow }, atIndex }]` (since 0.1.3; see "Threads" below) |

| What happened | `status` | `error.type` | `error.message` (`'en'`) | `error.message` (`'ja'`) |
|---|---|---|---|---|
| Syntax error | `syntax-error` | `'SyntaxError'` | `javac`'s wording (`';' expected`). Unsupported syntax gives `records are not supported yet` and so on | An explanation in Japanese |
| Compile error | `syntax-error` | `'CompileError'` | `javac`'s wording (`incompatible types: possible lossy conversion from double to int`). Classes and methods that exist in Java but are not supported yet: `… exists in Java, but it is not supported yet` | An explanation in Japanese |
| Uncaught exception | `runtime-error` | `getClass().getName()` (`'java.lang.ArithmeticException'`; a nested class is `'Main$E'`) | `getMessage()` (`'/ by zero'`; `null` if it is `null`) | An explanation and the exception line |
| Calls too deep | `runtime-error` | `'java.lang.StackOverflowError'` | `null` | An explanation of the depth |
| Deadlock (no thread can proceed) | `runtime-error` | `'Deadlock'` | `deadlock: no thread can proceed (main waits for the lock of Object@…; Thread-0 waits for the lock of Object@…)` | An explanation in Japanese (which thread waits for what) |
| A pool that was never shut down | `runtime-error` | `'PoolNotShutdown'` | `the program does not terminate: pool-1 was not shut down` | An explanation in Japanese |
| Step limit | `step-limit` | `null` | `Execution stopped: exceeded the maximum of N steps` | A sentence in Japanese |
| Engine bug | `internal-error` | `null` | The JavaScript error message | The same |

`'Deadlock'` and `'PoolNotShutdown'` are not Java exceptions: real Java hangs there, and here the run ends with an error ([ADR-023](adr/ADR-023-threads.md), addendum on the library). `error.line` is the last place that ran for a deadlock, and the place that created the pool for `PoolNotShutdown`. An uncaught exception in a thread other than `main` ends only that thread and does not stop the run (as in real Java), so if `main` ends normally the `status` is `'ok'` and the exception line is in `stderr`. When `main` ends with an uncaught exception, the other threads also run until they finish, as in real Java, and then the run ends with `runtime-error` (the exception of `main`; since 0.1.5).

A compile error found during execution (after the static checks) is also `syntax-error` with an empty `trace`. Only usage errors (`source` not a string, a wrong `lang`) throw a `TypeError`.

### createDebugger(result)

A tool that walks a `run` result one step at a time, forward or backward (the trace already exists, so going back is instant).

| Operation | Description |
|---|---|
| `stepIn()`, `stepBack()` | One event forward or back |
| `stepOver()`, `stepOut()` | Skip the inside of the current node, or run until the current method returns |
| `humanStep()`, `humanStepBack()` | Move by the units a person reads (declarations, assignments, conditions, each loop iteration, method calls and returns). Stops at the same places as the step button on the JavaVisualizer page. The stops may change between versions |
| `continue(breakpoints)` | Run until a line such as `[{ line: 3 }]` is hit |
| `getCurrentEvent()` | The current event (`null` when done) |
| `getVariables('local' \| 'all')` | The current variables (name → value; read values with `toJSON` and `repr`) |
| `getCallStack()` | The current call stack (with threads, that of the thread of the current event; for the other threads, see `getCurrentEvent().flows`) |
| `getConsoleOutput()` | The output fragments so far |
| `isDone()` | Whether the end has been reached |
| `cursor`, `trace` | The current position and the trace (read-only) |

```js
const result = run(`public class Main {
    public static void main(String[] args) {
        int total = 0;
        for (int i = 0; i < 3; i++) {
            total += i;
        }
    }
}`);
const dbg = createDebugger(result);
for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
  console.log(dbg.getCurrentEvent().loc.line, repr(dbg.getVariables('all').total, result));
}
// 3 0 → 4 0 → 4 0 → 5 0 → 4 0 → 4 0 → 5 1 → … (stops at the condition, the update and the body of each iteration)
```

### repr and typeName

`repr(value)` returns the text that can be made without calling user code (numbers, strings, `List`, `Map` and so on are the same as `println`). An object with a user-defined `toString()` is written as `Main$Node@?` without calling it.

`repr(value, result)`, given the `run` result the value came from, calls user-defined `toString()`.

- The record of the run (`trace`, `output`) does not change (it is called on a throwaway recorder; `println` inside `toString()` does not reach the output either)
- If `toString()` throws or does not finish within 10,000 steps, the text without calling it (`Main$Node@?`) is returned
- If `toString()` reads a static field, it reads the value **at the end of the run** (not the value at the event the value came from). If `toString()` writes a static field, the change stays for the next `repr` (trace values do not change)
- The hash after `@` in `Object.toString()` is always `?` (arrays too: `[I@?`). Trace values are copies of the objects during the run, so the number printed by `println` during the run cannot be reproduced
- A thread value is `Thread[#?,Thread-0,5,main]` (the number is `?`; the group is always `main`, not the empty group real Java prints for a terminated thread). Pools, `Future`, `CountDownLatch` and `ReentrantLock` have the same form as the real `toString()` (`java.util.concurrent.CountDownLatch@?[Count = 1]`), with the contents at the event the value was taken from (since 0.1.3)

For boxed types (`Integer` and so on), `typeName` gives the primitive name (`int`), because the engine does not create box objects. The declared type is in `types` of `traceToJSON`.

## Trace format

`trace` is an array of events, one recorded when the evaluation of an expression or statement begins (`enter`) and one when it ends (`exit`). Each event holds a copy (snapshot) of the variables at that moment, so you can go back to any point (omniscient debugging).

| Field | Description |
|---|---|
| `phase` | `'enter'` (evaluation begins) or `'exit'` (it ends) |
| `nodeType` | The kind of node (table below) |
| `loc`, `end` | Source positions `{ line, column }` (both 1-based; `end` includes the last character). `end` is set for expression nodes only and is `null` for statements. Cut the source from `loc` to `end` to get the node's text |
| `depth` | Nesting depth of the node |
| `callDepth` | Depth of method calls |
| `callStack` | The call stack `[{ name, loc, args, callId }]` (`callId` numbers each call, telling calls of the same method apart; a lambda body is `lambda`) |
| `env` | Copies of the variables: an array of name → value maps from the innermost scope outward (the last holds static fields named like `Main.count`; enum constants appear as `Color.RED`) |
| `types` | `traceToJSON` only: the declared types of the variables in `env` (name → `'int'`, `'Integer'`, `'List<String>'`). This tells a boxed type from `int`, and an `int` declaration from a `double` one |
| `value` | The result of the evaluation (`exit` only; read with `toJSON` and `repr`) |
| `matchIdx` | The index of the matching `enter`/`exit` |
| `flow`, `flows`, `races` | Threads ("Threads" below) |

Other fields (`frameEnvs`, `globalBlockVars`, `flowFrames` and so on) exist for the page and are not promised (`traceToJSON` leaves them out).

### Example: `int x = 1 + 2 * 3;`

A program with only this line in `main` gives 16 events.

| Index | phase | nodeType | value |
|---|---|---|---|
| 0 | enter | Program | |
| 1 | enter | BlockStatement (the body of `main`) | |
| 2 | enter | VariableDeclaration | |
| 3 | enter | BinaryExpression (`1 + 2 * 3`) | |
| 4 | enter | Literal | |
| 5 | exit | Literal | `1` |
| 6 | enter | BinaryExpression (`2 * 3`) | |
| 7 | enter | Literal | |
| 8 | exit | Literal | `2` |
| 9 | enter | Literal | |
| 10 | exit | Literal | `3` |
| 11 | exit | BinaryExpression | `6` |
| 12 | exit | BinaryExpression | `7` |
| 13 | exit | VariableDeclaration | |
| 14 | exit | BlockStatement | |
| 15 | exit | Program | |

### Threads

Once a second thread has been `start()`ed, events carry the fields below (traces of programs without threads do not). The fields have the same form as the goroutines of Go's interpreter library (go-interpreter). Threads switch only where one stops (`join`, `Thread.sleep`, a lock held by another thread, `wait`, `Future.get`, `await`, the end of a thread), so the same program always gives the same trace ([ADR-023](adr/ADR-023-threads.md)). `Thread.sleep` uses a virtual clock and does not really wait.

| Field | Contents |
|---|---|
| `flow` | The number of the running thread (flow of execution). 1 is `main`; the others are numbered in the order they were `start()`ed, not created |
| `flows` | All threads `[{ id, name, kind, state, wait, createdAt, loc, callStack }]`. `name` is the real `getName()` (`main`, `Thread-0`, `pool-1-thread-1`); `kind` is `'main'` or `'thread'`; `state` is `'running'`, `'runnable'`, `'waiting'` or `'done'`; `wait` is a short English description of what it waits for (`'WAITING (join Thread-0)'`, `'TIMED_WAITING (sleep 100 ms)'`, `'BLOCKED (lock Counter@… held by Thread-0)'`, `'WAITING (Future of pool-1-thread-1)'` and so on; it starts with the real `getState()` name); `createdAt` is where `start()` was called (for a pool thread, the `submit` or `execute` that created it). For the running thread, `loc` and `callStack` are `null` (the event's `loc` and `callStack` are that thread's) |
| `races` | On the event that found possible data races, `[{ variable, write, loc, flow, prev: { write, loc, flow } }]`: two threads read or wrote the same field (or collection) without a happens-before relation through synchronization (`start`, `join`, `synchronized`, `AtomicInteger`, `ReentrantLock`, `CountDownLatch`, `Future.get`, `ConcurrentHashMap` and so on), and one of them was a write. `variable` is the name on the page (`Main.count`). Each place is reported once. The result's `races` collects them too, with the index of the event `atIndex` |

`getCallStack()` and `getVariables()` of `createDebugger` belong to the thread running at the current event. The method names and arguments of stopped threads are in the `callStack` of `flows` (read their variables at the events where that thread runs). Data races do not stop the run (with the fixed order no value is lost either; they are only marked). `flows` grows with the number of threads times the number of events, so `traceToJSON(trace, { flows: false })` can leave it out.

### Node types

Constructs with the same meaning reuse the JavaScript (ESTree) names; Java-specific constructs get new names.

| nodeType | Java |
|---|---|
| `Program` | The whole program (initializing static fields and calling `main`) |
| `FieldDeclaration` | Initializing a static field |
| `BlockStatement` | `{ … }` (including method bodies) |
| `VariableDeclaration` | A variable declaration (`int x = 1;`) |
| `ExpressionStatement` | An expression statement |
| `AssignmentExpression`, `UpdateExpression` | Assignment (`=`, `+=` and so on), `++`/`--` |
| `Identifier`, `Literal`, `ThisExpression` | Names, literals, `this` |
| `BinaryExpression`, `UnaryExpression`, `LogicalExpression` | Binary and unary operators, `&&`/`\|\|` |
| `ConditionalExpression`, `CastExpression`, `InstanceofExpression` | The conditional operator (`c ? a : b`), casts, `instanceof` |
| `CallExpression`, `MemberExpression` | Method calls, fields and array elements |
| `NewExpression`, `NewArrayExpression`, `ArrayExpression` | `new` (a constructor call), `new int[n]`, an array initializer `{1, 2}` |
| `LambdaExpression`, `MethodReference` | Lambda expressions, method references (`Integer::compare`) |
| `LambdaCall`, `LambdaBody` | One call of a lambda by a built-in method (`forEach`, `sort` and so on), the body of an expression lambda ([ADR-010](adr/ADR-010-lambdas.md)) |
| `IfStatement`, `WhileStatement`, `DoWhileStatement`, `ForStatement`, `ForOfStatement` | `if`, `while`, `do while`, `for`, the enhanced `for` |
| `SwitchStatement`, `SwitchExpression`, `YieldStatement` | The `switch` statement, the `switch` expression, `yield` |
| `BreakStatement`, `ContinueStatement`, `ReturnStatement`, `EmptyStatement` | `break`, `continue`, `return`, `;` |
| `TryStatement`, `ThrowStatement` | `try`, `throw` |
| `SequenceExpression` | `,` in the init and update of a `for` |
| `LoopBinding` | Assigning the loop variable on each iteration of the enhanced `for` (not in the AST; made only when recording. [ADR-003](adr/ADR-003-ast-and-trace.md)) |
| `CatchBinding` | Where `catch` catches an exception |
| `CaseMatch` | The matching `case` of a `switch` ([ADR-008](adr/ADR-008-interfaces-enums-switch.md)). For a type pattern (`case Integer i`), it is made where the type matches, and the pattern variable is created inside it (the `when` condition comes after. [ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)) |
| `IteratorCall` | One call of `iterator()`, `hasNext()` or `next()` of your own `Iterable` by the enhanced `for` (located at the expression right of `:`; not in the AST, made only when recording. [ADR-021](adr/ADR-021-user-iterables.md)) |
| `ResourceClose` | One call of a resource's `close()` by `try (resource)` (located at the resource variable's name; not in the AST, made only when recording. [ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)) |

## JSON form of values

Trace values stay in the engine's internal representation, which is not promised. Read them in the following form through `toJSON` and `traceToJSON` (this form is promised). `toJSON` never calls user code.

| Java | JSON |
|---|---|
| `int`, `short`, `byte` | A number (`3`) |
| `long` | `{"type": "long", "value": "9223372036854775807"}` (always this form) |
| `double` | `{"type": "double", "value": 0.5}` (`Infinity`, `-Infinity` and `NaN` as strings) |
| `char` | `{"type": "char", "value": "a"}` |
| `boolean`, `null` | A boolean, `null` |
| `String` | `{"type": "String", "value": "hi"}` |
| Boxed types such as `Integer`, `Long`, `Double` | The same form as the primitive inside (`1000`). The declared type is in `types` |
| `BigInteger` | `{"type": "BigInteger", "value": "265252859812191058636308480000000"}` (a decimal string; since 0.1.17, [ADR-037](adr/ADR-037-big-integer.md)) |
| `LocalDate`, `LocalTime`, `LocalDateTime`, `Period`, `Duration` | `{"type": "LocalDate", "value": "2026-12-29"}` (`value` is `toString()`; `DateTimeFormatter` has the same form with its pattern as the value; since 0.1.18, [ADR-038](adr/ADR-038-dates-and-times.md)) |
| Arrays | `{"type": "array", "elemType": "int", "items": [...]}` (2-D arrays are arrays of arrays with `elemType` `"int[]"`) |
| `ArrayList`, `List.of` | `{"type": "list", "class": "ArrayList", "items": [...]}` (`List.of` has `"class": "List"`) |
| `LinkedList`, `Stack`, `ArrayDeque`, `PriorityQueue` | `{"type": "list", "class": "ArrayDeque", "items": [...]}` (`class` is the class that was created. Items are in iteration order, the same as the real `println`: a `Stack` from the bottom, a `PriorityQueue` in the order of its heap array. [ADR-019](adr/ADR-019-queues-and-stacks.md)) |
| `HashSet`, `TreeSet` and so on | `{"type": "set", "class": "HashSet", "items": [...]}` (in iteration order, the same as real Java) |
| `HashMap`, `TreeMap` and so on | `{"type": "map", "class": "HashMap", "entries": [[key, value], ...]}` (in iteration order) |
| `Map.Entry` | `{"type": "entry", "key": ..., "value": ...}` |
| `StringBuilder` | `{"type": "StringBuilder", "value": "ab"}` |
| `Optional`, `OptionalInt` and so on | `{"type": "Optional", "value": ...}` (`type` is the class name, so `OptionalInt` has the same form; no `value` when empty) |
| `enum` constants | `{"type": "enum", "class": "Main$Color", "name": "RED"}` |
| Objects | `{"type": "object", "class": "Main$Node", "attrs": {"val": 1, "next": null}}` (a nested class is `Main$Node`, an anonymous class `Main$1`, a class declared in a method `Main$1Node`; variables and the outer object captured by an anonymous or local class are not in `attrs`; captured variables appear in `env` as local variables of the methods that use them. [ADR-028](adr/ADR-028-anonymous-classes.md), [ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)). The value of `new ArrayList<>() {{ ... }}` has the form of an ordinary list |
| Exceptions | `{"type": "exception", "class": "java.lang.ArithmeticException", "message": "/ by zero", "attrs": {...}}` |
| Lambdas and method references | `{"type": "lambda", "name": "(p, q) -> p - q"}` (`name` is the page's label and may change between versions) |
| Streams | `{"type": "stream", "class": "IntStream"}` (the contents are lazy and not written) |
| `Iterator` | `{"type": "iterator", "class": "Iterator"}` (how far it has gone is not written) |
| `Collectors.toList()` and so on | `{"type": "collector", "kind": "toList"}` |
| A method being called (`fib` in `fib(5)`, the value of `System.out.println`) | `{"type": "method", "name": "fib"}` (since 0.1.1; 0.1.0 wrote JavaScript source for built-in methods) |
| `Scanner` | `{"type": "builtin", "name": "Scanner"}` (since 0.1.1) |
| The value of `getClass()` and `Dog.class` | `{"type": "builtin", "name": "Class", "class": "Main$Dog"}` (`class` is the same as `getName()`; since 0.1.9. [ADR-029](adr/ADR-029-override-and-getclass.md)) |

Where the same object is referenced from two places (including cycles), the first place gets `"id": n` and later ones are written `{"type": "ref", "id": n}`. **`String` works the same way**: a `String` that is the same by `==` becomes a `ref`, while a `String` that is only `equals` (`new String("hi")`) is written as a separate object, so the difference between `==` and `equals` can be read from the JSON. String literals are shared as in real Java, so the same literal becomes a `ref`. `enum` constants and boxed values never get an id. In `traceToJSON` the numbers are consistent within one event (identity across events is not written).

Events of `break`, `continue` and `yield` statements have no `value` (since 0.1.1; 0.1.0 wrote an internal marker of the evaluator as `unknown`).

`traceToJSON(trace, { env: false, flows: false })` leaves out `env`, `types` and `flows` of each event. Including `env` grows the output by the number of events times the size of the variables (it can reach hundreds of MB for 100,000 events).

## Known Limitations

### Syntax, classes and methods

The examples below give an error (`syntax-error`); `tests/library.test.js` checks that they really are not supported. When one becomes supported, remove it from this table. Examples go inside `main` (those starting with `static` or `record` go inside the class).

| Item | Example | Result |
|---|---|---|
| `float` | `float f = 1.5f;` | CompileError (not supported) |
| Generic `record` | `record Box<T>(T v) { }` | SyntaxError (not supported) |
| Record patterns | `Object o = 1; if (o instanceof Integer(int x)) { }` | SyntaxError (not supported) |
| `assert` | `assert 1 > 0;` | SyntaxError (not supported) |
| Anonymous classes that override methods of a collection | `java.util.List<Integer> xs = new java.util.ArrayList<>() { public int size() { return 0; } };` | CompileError (not supported) |
| Classes inside an anonymous class | `Object o = new Object() { class In { } };` | SyntaxError (not supported) |
| `BigDecimal` | `java.math.BigDecimal b = null;` | CompileError (not supported) |
| Clock time | `long t = System.currentTimeMillis();` | CompileError (not supported) |
| Reading and writing files | `java.io.File f = new java.io.File("a.txt");` | CompileError (not supported) |
| Parallel streams | `long n = java.util.List.of(1, 2).parallelStream().count();` | CompileError (not supported) |
| `CompletableFuture` | `java.util.concurrent.CompletableFuture<Integer> f = java.util.concurrent.CompletableFuture.supplyAsync(() -> 1);` | CompileError (not supported) |
| Virtual threads | `Thread t = Thread.ofVirtual().start(() -> { });` | CompileError (not supported) |
| Interrupting a thread | `Thread t = new Thread(() -> { }); t.interrupt();` | CompileError (not supported) |
| Regular expressions | `java.util.regex.Pattern p = java.util.regex.Pattern.compile("a");` | CompileError (not supported) |

Also missing: multiple files, resolving `package`, and reflection (the value of `getClass()` or `Dog.class` offers only `getName()`, `getSimpleName()` and `isInstance()`). `getClass()` on values whose real class is internal to the JDK (`List.of(...)`, `keySet()`, lambdas and so on) is reported as not supported. The full supported range is the same as [Supported Java in the README](../README.en.md#supported-java).

Differences from real Java:

- `==` on boxed values: when two variables point to the same box (`Integer y = x; x == y`), the result is `false` if the value is outside -128 to 127 (real Java gives `true`. [ADR-007](adr/ADR-007-collections-and-wrappers.md))
- The hash numbers in `Object.toString()` and in printed arrays differ from real Java (also in `println` during the run; `repr` shows `?`)
- Threads (`Thread`, `synchronized`, `AtomicInteger`, `ExecutorService`, `wait`/`notify`, etc.): threads switch only where one stops (`join`, `Thread.sleep`, a lock held by another thread, `wait`, `Future.get`, the end of a thread), so they always run in the same order (in real Java the order may change from run to run). `Thread.sleep` does not really wait. A deadlock, or a pool that was never shut down, ends with `runtime-error` (`'Deadlock'`, `'PoolNotShutdown'`) instead of hanging as in real Java. The visibility differences of `volatile` (the memory model), `Timer` and thread priorities are not supported ([ADR-023](adr/ADR-023-threads.md))

### Execution

| Item | Description |
|---|---|
| Call depth | `StackOverflowError` at 2,000 levels including `main` (real Java goes deeper. [ADR-016](adr/ADR-016-common-core-depth.md)). Nested `toString`, `compareTo` and lambdas called from inside built-in methods (string concatenation, `println`, `sort` and so on) stop earlier, on the host JavaScript stack |
| Length of a run | Stops at `maxSteps` (default 100,000 events). The whole trace is kept in memory, so raising it uses a lot of memory |
| Random numbers | `Math.random()` gives the same sequence on every run (seeded with 42; the values differ from real Java). `java.util.Random` with a seed (`new Random(42)`) gives the same sequence as real Java, and so does `Collections.shuffle(list, rnd)`. An unseeded `new Random()` or `Collections.shuffle(list)` differs on every run ([ADR-022](adr/ADR-022-java-util-random.md)) |
| Concurrency | A run goes to the end synchronously (`run` blocks until it returns). To keep a page responsive during long runs, call it inside a Web Worker |

## Versions and changes

Versions are `0.MINOR.PATCH`, counted separately from releases of the JavaVisualizer page.

- **MINOR**: when the promised API, trace fields or JSON form of values change in an incompatible way
- **PATCH**: when the forms stay the same but the trace of the same program changes (stops, error wording, newly supported syntax), including updates of the shared core

Old versions are not fixed (a bug fix is a new PATCH). The contents of a pinned-version URL never change.

### Change log

| Version | Date | Changes |
|---|---|---|
| 0.1.0 | 2026-12-11 | First version. Shared core `multilang-core-2026.12.08` |
| 0.1.1 | 2026-12-11 | Engine gaps fixed ([ADR-018](adr/ADR-018-engine-gaps.md)): nested class names are `Main$E`, a nested class can use the outer class's static members by simple name, the range forms of `Arrays.sort` and `fill`, `iterator()`, `list.addAll(index, …)`, `to` and similar words as names, and inferring `<>` without a target type. JSON of values: method values are `method` (was JavaScript source), `Scanner` is `builtin`, and `break` and similar statements have no `value` (was `unknown`). Same shared core |
| 0.1.4 | 2026-12-13 | Labeled `break` and `continue` (`break outer;`, `continue outer;`, also `break` to a label on a non-loop statement such as a block), with `javac`'s errors `undefined label`, `not a loop label` and `label … already in use` ([ADR-027](adr/ADR-027-labeled-break-continue.md)). No new node type (labels do not appear in the trace). Traces of the samples and test programs that ran on 0.1.3 are the same (`compare-lib-release.mjs`; the 1 that differs is a program that now runs). Same shared core |
| 0.1.5 | 2026-12-13 | When `main` ends with an uncaught exception, the other threads now run until they finish, as in real Java, and then the run ends with `runtime-error` (the exception of `main`); up to 0.1.4 the run ended at the exception of `main` ([ADR-023](adr/ADR-023-threads.md), addendum on the library, example 6). If the other threads then cannot proceed, real Java hangs, so the run ends with `'Deadlock'` and the line of the exception of `main` goes to `stderr`. Traces of programs without threads are unchanged |
| 0.1.6 | 2026-12-28 | Arithmetic that throws `ArithmeticException` on overflow: `Math.addExact`, `subtractExact`, `multiplyExact`, `incrementExact`, `decrementExact`, `negateExact`, `toIntExact` and `absExact` (`int` and `long` versions). Method references to `Math` (`Math::max`, `Math::addExact`) no longer stop with `cannot find symbol`. The Japanese `error.message` now explains an `ArithmeticException` according to its message (it always said the integer was divided by 0; exceptions the program creates itself get no explanation). Traces of the samples and test programs that ran on 0.1.5 are unchanged (`compare-lib-release.mjs`; the 2 that differ are programs that newly run). Shared core `multilang-core-2026.12.15` |
| 0.1.7 | 2026-12-28 | All `Math` methods now check the number and types of their arguments, as `javac` does: `Math.sqrt("a")`, `Math.floorMod(1.5, 2)`, `Math.max(1)` and method references whose types do not fit (`Function<String, Double> f = Math::sqrt;`) are a `syntax-error` (up to 0.1.6 they ran and gave `NaN` and the like). A `null` wrapper argument throws `NullPointerException`. `Math.floorMod(long, int)` returns `int`, as in real Java (it returned `long`, so `int x = Math.floorMod(5L, 2);` was wrongly a `syntax-error`). Traces of the samples and test programs that ran on 0.1.6 are unchanged (`compare-lib-release.mjs`; the 1 that differs is a new test program that passes `null` wrappers). The shared core is the same |
| 0.1.8 | 2026-12-29 | Added anonymous classes (`new Comparator<String>() { ... }`, `new Animal("Pochi") { ... }`; [ADR-028](adr/ADR-028-anonymous-classes.md)) and classes that implement `java.util.function` interfaces (`implements Function<...>`). Fixed results that silently differed from real Java: `split` drops all trailing empty strings (`",,".split(",").length` is 0), handles the limit argument and Java's `\s` and similar regex classes (patterns that cannot be converted yet are reported as not supported); and the set of whitespace characters used by `Character.isWhitespace`, `strip`, `isBlank`, `trim` and `Scanner`. Fixed correct programs that were rejected: `>>` in `new HashMap<A, List<B>>()`, `String args[]` and `int board[][]`, passing `Integer[]` as `Object[]` (storing the wrong element type throws `ArrayStoreException`), casting an `Integer` with `(double)`, `Long.valueOf`, concatenation with a `String` variable holding `null` (`s + 1` is `null1`), and the type of fields inherited from a generic class. Wrong argument types such as `Integer.parseInt(5)` and a missing `public` on a method that implements an interface method are now `syntax-error`, as in `javac`. A `getMessage()` overridden by the program is used when the exception is printed. Class names in `NullPointerException` messages match real Java (`Main$Box.get()`; previously `Box<T>.get()`). Traces of the samples and test programs that ran in 0.1.7 are unchanged (`compare-lib-release.mjs`; the 9 that differ are programs added for this version). The JSON form of values and the common core are the same |
| 0.1.9 | 2026-12-29 | A misplaced `@Override` and duplicate methods, constructors and fields are now `syntax-error`, as in `javac` (they used to run without an error). Added `getClass()` on values (`getName()`, `getSimpleName()`, `==`, `equals`; [ADR-029](adr/ADR-029-override-and-getclass.md)). Fixed: calling inherited methods such as `hashCode()` and `getMessage()` without a receiver inside your own class was an error; `super.toString()` ended in `StackOverflowError`; `println` of a class that overrides `hashCode()` differed from real Java (`Main$P@1f`); a class that implements `Comparable<C>` with only `compareTo(Object)` was accepted; right after `super(m)` in a two-level exception hierarchy, `this` in the outer constructor still showed the old message. Traces of the samples and test programs that ran in 0.1.8 are unchanged (`compare-lib-release.mjs`; the 2 that differ are programs added for this version). The JSON form of values only gains the `getClass()` value; the common core is the same |
| 0.1.10 | 2026-12-29 | Added class literals (`Dog.class`, `int[].class`, `List.class`; the same value as `getClass()`, with `isInstance` and `synchronized (Main.class)`) and `java.util.Objects` (`hash`, `equals`, `hashCode`, `toString`, `isNull`, `nonNull`, `requireNonNull`, `requireNonNullElse`; [ADR-030](adr/ADR-030-class-literals-and-objects.md)). In the trace a class literal is a `Literal` event. Traces of the samples and test programs that ran in 0.1.9 are unchanged (`compare-lib-release.mjs`; the 4 that differ are programs added for this version). The JSON form of values and the common core are the same |
| 0.1.11 | 2026-12-29 | Added casts of lambdas and method references (`(Runnable) () -> ...`; this used to throw `ClassCastException`) and lambdas for `Iterable`, `AutoCloseable` and `Comparable` (`Iterable<Integer> it = () -> xs.iterator();` works in the enhanced `for` and `forEach`). `instanceof` on a lambda value now follows the interface it was assigned to (it used to be always `false` except for `Object`; [ADR-031](adr/ADR-031-lambda-value-types.md)). The JSON form of values and the common core are the same. Traces of the samples and test programs that ran in 0.1.10 are unchanged (`compare-lib-release.mjs`; the 2 that differ are programs added for this version) |
| 0.1.12 | 2026-12-29 | Type arguments of generic methods are now also inferred from the type the result is assigned or passed to ([ADR-032](adr/ADR-032-target-typing.md)). Fixed correct programs that were rejected: `Comparator<String> c = rev();` (with `<T extends Comparable<T>>`), `List<Object> xs = one(1);`, `List<Number> xs = List.of(1, 2.5);`, passing `List.of(1, 2)` as `List<Number>`, and `Comparable<String> c = "a";`. Calls whose result cannot fit the target (`String s = empty();`) are now `syntax-error`, as in `javac`. The JSON form of values and the common core are the same. Traces of the samples and test programs that ran on 0.1.11 are the same (`scripts/compare-lib-release.mjs`; the 2 that differ are test programs added in this version) |
| 0.1.13 | 2026-12-29 | Values whose type is a type parameter bounded by a library type (`T extends List<Integer>`, `T extends Map<K, V>`, `T extends Integer` and so on) can now use the methods of that type, the enhanced `for` and arithmetic ([ADR-033](adr/ADR-033-bounded-by-library-types.md); correct programs used to be `syntax-error`). In `<E, T extends Collection<E>>`, `E` is inferred from the argument. The JSON form of values and the common core are the same. Traces of the samples and test programs that ran in 0.1.12 are unchanged (`compare-lib-release.mjs`; the 2 that differ are programs added for this version) |
| 0.1.14 | 2026-12-29 | Classes, methods and fields that are not supported yet are no longer reported as if they were spelling mistakes ([ADR-034](adr/ADR-034-unsupported-names.md)). `error.message` is `java.math.BigInteger exists in Java, but it is not supported yet` for names that exist in Java (it was `cannot find symbol`), `cannot find symbol (check the spelling; it may also just not be supported yet)` when it is unknown which, and still `cannot find symbol` for misspellings. `status` (`syntax-error`) and `error.type` (`CompileError`) are unchanged. Expressions that start with a package name (`java.util.concurrent.Executors.newFixedThreadPool(1)`) now work. The JSON form of values and the common core are the same. Traces of the samples and test programs that ran on 0.1.13 are the same (`compare-lib-release.mjs`) |
| 0.1.15 | 2026-12-29 | Added initializer blocks (`static { ... }` and `{ ... }`, also in anonymous classes), `import static` (`max(1, 2)`, `PI`), `System.out.format`, and unqualified `values()`, `valueOf(...)`, `name()` and `ordinal()` inside an `enum` ([ADR-035](adr/ADR-035-initializer-blocks-and-static-import.md)). **Fixed**: field initializers read a constructor parameter of the same name (`y` in `int x = 5; int y = x + 1; P(int x) { ... }`). New event node type `InitializerBlock` (for `static { ... }`; its statements run in a frame named `static { }`). Exceptions during static initialization are now `ExceptionInInitializerError` (and `NoClassDefFoundError` from the second use), as in real Java. The JSON form of values and the common core are the same. Traces of the samples and test programs that ran on 0.1.14 are the same (314 compared with `compare-lib-release.mjs`; only the programs added in this version differ) |
| 0.1.16 | 2026-12-29 | Added classes, records, enums and interfaces declared inside a method, and `new ArrayList<>() {{ add(1); }}` (also queues, maps and sets; [ADR-036](adr/ADR-036-local-classes-and-collection-initializers.md)). **Fixed**: `Arrays.sort(array)` silently left arrays of your own `Comparable` classes and enums unsorted (and did not throw for `null` or mixed elements); the order of `NaN`, `-0.0` and large `long` values; and a compile error for `extends Thread` or `new Thread(...) { ... }` without `run()`. The statements inside `{{ ... }}` run in a frame named `Main$1`. No new event node types; the JSON form of values and the common core are the same. Traces of the samples and test programs that ran on 0.1.15 are the same (324 compared with `compare-lib-release.mjs`; only the programs added in this version differ) |
| 0.1.17 | 2026-12-29 | Added `java.math.BigInteger` ([ADR-037](adr/ADR-037-big-integer.md)). Its JSON form is the new `{"type": "BigInteger", "value": "..."}`. **Fixed**: `==` between types that real Java rejects at compile time (`s == 'a'`, `s == 5`, unrelated classes) silently gave `false`. No new event node types; the common core is the same. Traces of the samples and test programs that ran on 0.1.16 are the same (334 compared with `compare-lib-release.mjs`; only the programs added in this version differ) |
| 0.1.18 | 2026-12-29 | Added dates and times (`LocalDate`, `LocalTime`, `LocalDateTime`, `Period`, `Duration`, `DayOfWeek`, `Month`, `ChronoUnit`, `DateTimeFormatter`; [ADR-038](adr/ADR-038-dates-and-times.md)). Their JSON form is the new `{"type": "LocalDate", "value": "2026-12-29"}`. **Fixed**: `List.of(array)`, `Set.of(array)` and `Stream.of(array)` made a list of one array instead of its elements; `Collectors.toMap(..., TreeMap::new)` gave the wrong order and `groupingBy(..., TreeMap::new, ...)` stopped with an internal error; a misspelled enum constant in `case` is now a compile error. No new event node types; the common core is the same. The traces of the samples and test programs that ran on 0.1.17 are the same (338 compared with `compare-lib-release.mjs`; only the programs added in this version differ) |
| 0.1.19 | 2026-12-30 | Fixed results that differed from real Java without an error: `new String(char[])` and `StringBuilder.append(char[])` gave `[C@…`; `Integer.toHexString('Z')` and the other static methods of `Integer` gave `0` for a `char`; `Character.isLetter(90)` (an `int` code point); `Arrays.fill(doubleArray, 3)`; a `char` as a list index or a string position. Fixed correct programs that were rejected: a `final` local variable without an initializer (`final int u; if (c) u = 1; else u = 2;`; assigning it twice or in a loop is a compile error with the `javac` message), a variable used after a `switch` whose `default` throws, `V<?>` for `class V<T extends Number>`, a lambda assigned to an interface that extends `Function`. `AbstractMap.SimpleEntry`, `implements LongSupplier` and `extends LinkedList<T>` are reported as not supported yet. The API, the trace fields and the JSON form of values are unchanged |
| 0.1.20 | 2026-12-30 | Added `AbstractMap.SimpleEntry` and `AbstractMap.SimpleImmutableEntry` (`new AbstractMap.SimpleEntry<>(k, v)`; [ADR-039](adr/ADR-039-simple-entry.md)). Their JSON form is the same `{"type": "entry", …}` as `Map.Entry`. The fully qualified `java.util.Map.Entry<K,V>` is now accepted. The API, the trace fields and the JSON form of values are unchanged |
| 0.1.21 | 2026-12-30 | `Map.Entry.comparingByKey()` and `comparingByValue()` are now reported as not supported yet, where they were reported as `cannot find symbol` (also `java.util.Map.Entry.…`, and `Entry.…` with `import java.util.Map.Entry;`). The API, the trace fields and the JSON form of values are unchanged |
| 0.1.22 | 2026-12-31 | Fixed differences from real Java. **Now rejected, as `javac` does**: assigning to a `final` parameter, a `catch (final …)` variable or a `final` variable of an enhanced `for`; assigning a `Map.Entry` or a `SimpleImmutableEntry` to an `AbstractMap.SimpleEntry` variable, casting or comparing them with `==`. **Now accepted**: arithmetic on a value whose wildcard or type-parameter bound is a wrapper type (`v.get() + 1` and `int k = v.get();` for `V<? extends Integer>`); assigning to a variable that has the same name as a `final` variable of another block. **Messages**: `AbstractMap.SimpleEntry` is now its own type under `Map.Entry`, so variable types and messages say `SimpleEntry<String,Integer>` ([ADR-039](adr/ADR-039-simple-entry.md)); the message for assigning to a blank `final` in an inner loop and continuing the outer loop matches `javac`. The API, the trace fields and the JSON form of values are unchanged (`varTypes` in the trace says `SimpleEntry<…>` for such variables, where it said `Entry<…>`) |
| 0.1.23 | 2026-12-31 | Fixed differences from real Java. **Now rejected, as `javac` does**: copying a list of `Integer` into an `ArrayList<String>` with `new ArrayList<>(…)` (also maps, sets and queues; it ran without an error and the contents did not match the type); a wrong number of type arguments on a built-in generic type (`Map<String>`, `String<Integer>`); constant `case` labels in a `switch` on a wildcard or type-parameter value (`switch (v.get()) { case 3: … }`); `SimpleEntry` without an import in a file that also writes `AbstractMap.SimpleEntry`. **Messages**: assigning or returning the result of a generic static method to an unrelated type (`ArrayList<String> x = List.of("a");`) is reported with the wording of `javac`. The API, the trace fields and the JSON form of values are unchanged |
| 0.1.3 | 2026-12-13 | Wider Java: `java.util.Random` (with a seed, the same sequence as real Java; [ADR-022](adr/ADR-022-java-util-random.md)), `Arrays.asList` (a list backed by the array; [ADR-024](adr/ADR-024-arrays-aslist-deeptostring.md)), generic interfaces and inheriting generic classes ([ADR-025](adr/ADR-025-generic-interfaces.md)), wildcards ([ADR-026](adr/ADR-026-wildcards.md)), `flatMap` ([ADR-011](adr/ADR-011-streams.md) addendum), `new Scanner("…")` (reading a string; [ADR-005](adr/ADR-005-scanner-input.md) addendum), and threads (`Thread`, `synchronized`, `AtomicInteger`, `ExecutorService`, `Future`, `CountDownLatch`, `ReentrantLock`, `wait`/`notify`, `ConcurrentHashMap`; [ADR-023](adr/ADR-023-threads.md)). New result fields `stderr` (the line of an exception in another thread; `output` is standard output only) and `races`, `level` in `consoleLogs`, event fields `flows` and `races` (`flow` was already written since 0.1.2 and is now documented), `flows: false` for `traceToJSON`, and `--no-flows` for the CLI. A deadlock and a pool that was never shut down are `runtime-error` (`'Deadlock'`, `'PoolNotShutdown'`). The JSON form of values is unchanged (threads, pools, `Future` and so on use the object form). Also, the group in `toString()` of a terminated thread is now empty as in real Java (`Thread[#3,Thread-0,5,]`). Of the samples and test programs that ran on 0.1.2, the traces of 3 changed, all bugs in 0.1.2: calling a `default` method on a lambda value of your own interface called the lambda body instead (the output differed from real Java; [ADR-025](adr/ADR-025-generic-interfaces.md)), `new Scanner("…")` did not read the string and threw `InputMismatchException`, and `new Scanner((String) null)` did not throw `NullPointerException` (`compare-lib-release.mjs`; the other 30 of the 33 that differ are programs that now run). Same shared core |
| 0.1.2 | 2026-12-12 | Wider Java: queues and stacks (`ArrayDeque`, `LinkedList`, `Stack`, `PriorityQueue`; [ADR-019](adr/ADR-019-queues-and-stacks.md)), `record`, variable-arity parameters, try-with-resources and type patterns in `switch` ([ADR-020](adr/ADR-020-records-varargs-resources-patterns.md)), and your own `Iterable` and `Iterator` ([ADR-021](adr/ADR-021-user-iterables.md)). New event node types `ResourceClose` and `IteratorCall`. The JSON form of values is unchanged (queues and stacks use the list form; records and your own iterators use the object form). Traces of the samples and test programs that ran on 0.1.1 are the same (`compare-lib-release.mjs`; the 14 that differ are programs that now run). Same shared core |

## For maintainers (steps inside this repository)

- Build: `node scripts/build-lib.mjs` (current source as `java-interpreter.js` and `java-interpreter-cli.mjs` in `dist/`). The site build (`scripts/build.mjs`) also puts them in `web/lib/` for local checks
- Release: update the version in `src/lib/version.js` and the change log here, commit, then `node scripts/build-lib.mjs --release` (it checks a clean working tree, that the shared-core worktree matches the CI tag, and that the tag does not exist yet). See the differences from the previous version with `node scripts/compare-lib-release.mjs`. Creating the Release (tag `java-interpreter-vX.Y.Z`) needs Tanaka's confirmation
- Publishing: the deploy workflow replaces `lib/` on Pages with released versions only (`scripts/lib-releases.mjs`)
- `npm run doctor` reports changes not yet in a Release
- The plan and history are in [library-plan.md](library-plan.md) and the decision in [ADR-017](adr/ADR-017-interpreter-library.md) (both in Japanese)
