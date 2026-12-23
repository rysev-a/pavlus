# Mixed Store workloads

Run `node --test store-mixed.test.mjs` and `node store-mixed.mjs` in docs/benchmarks with repository and benchmark dependencies and Playwright Chromium installed. The benchmark overwrites [store-mixed.json](store-mixed.json). The tables below describe the recorded run on Apple M4 with Chromium 159.

## What changes

The [prototype](mutable-store.js) specializes in a single list of numeric IDs and string names. It assumes ownership of its state. Keep the state object and read its rows property again after a write because the array can change. Both prototypes use inverse commands for undo. Current Pavlus supports general paths and may retain previous arrays for undo.

- **Original** uses splice for insertion and removal, and copyWithin for moves.
- **Adaptive** uses push, pop, shift and unshift at the ends. Interior insertion grows the array by one and shifts the suffix with copyWithin. Interior removal and moves use the number of displaced rows to decide whether to copy. Starting at max(40, ceil(length / 5)), the first qualifying write and every 32nd after that copy the array. Moves and removals share a counter per Store. Other writes shift the affected interval in place.

## Workloads

These synthetic sessions represent common list interactions. Each contains 60 shuffled groups of 20 commands. Every variant receives the same commands and a separate initial state.

| Scenario | Name edits | Inserts | Removes | Moves | Position |
|---|---:|---:|---:|---:|---|
| Catalog | 80% | 5% | 5% | 10% | Append products and edit or remove at random |
| Board | 20% | 10% | 10% | 60% | Random positions |
| Feed | 10% | 45% | 45% | 0% | Prepend new items, drop the oldest and edit the first 30 |

Four out of five moves on average travel 1–25 positions. Other moves draw a distance across the entire list. Both directions are equally likely.

## Time per write

Median microseconds per write. Lower is faster. Each sample averages 1,200 consecutive synchronous Store calls in a dedicated Web Worker. Execution order rotates. Three warmups precede 12 measured samples per case. Data preparation, two forced collections before each round, correctness checks and undo are outside timing. No DOM, engine dispatch or rendering. See the JSON for quartiles.

The main advantage came from the specialized mutable representation and journal. The adaptive policy did not consistently improve the first prototype. On the 10,000-row board with history, it took about 16% longer. The catalog and feed interquartile ranges for the prototypes overlap. Small differences should be treated as inconclusive.

Every run checks final row order, names and history length. With history enabled, undoing the last 1,000 writes must reproduce the state at write 200. Separate tests check after every individual command and undo.

### History on

| Rows | Workload | Current | Original | Adaptive | Current / adaptive |
|---:|---|---:|---:|---:|---:|
| 1000 | catalog | 0.746 | 0.125 | 0.137 | 5.4× |
| 1000 | board | 1.067 | 0.104 | 0.171 | 6.2× |
| 1000 | feed | 3.546 | 0.171 | 0.163 | 21.8× |
| 10000 | catalog | 6.169 | 0.175 | 0.177 | 34.9× |
| 10000 | board | 12.992 | 0.231 | 0.267 | 48.7× |
| 10000 | feed | 42.823 | 0.333 | 0.323 | 132.6× |
| 50000 | catalog | 32.854 | 0.365 | 0.335 | 98.1× |
| 50000 | board | 85.815 | 0.660 | 0.729 | 117.7× |
| 50000 | feed | 207.773 | 1.594 | 1.517 | 137.0× |

### History off

| Rows | Workload | Current | Original | Adaptive | Current / adaptive |
|---:|---|---:|---:|---:|---:|
| 1000 | catalog | 0.740 | 0.058 | 0.071 | 10.4× |
| 1000 | board | 0.990 | 0.077 | 0.108 | 9.2× |
| 1000 | feed | 3.433 | 0.075 | 0.083 | 41.4× |
| 10000 | catalog | 4.962 | 0.110 | 0.113 | 43.9× |
| 10000 | board | 8.571 | 0.183 | 0.202 | 42.4× |
| 10000 | feed | 32.206 | 0.275 | 0.256 | 125.8× |
| 50000 | catalog | 24.785 | 0.290 | 0.250 | 99.1× |
| 50000 | board | 42.067 | 0.581 | 0.617 | 68.2× |
| 50000 | feed | 159.654 | 1.517 | 1.446 | 110.4× |
