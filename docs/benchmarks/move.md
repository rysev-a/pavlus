# When to copy a list for a move

Run `node move.mjs` from docs/benchmarks with the same dependencies as [the list experiment](mutable.md). This regenerates [move.json](move.json). The recorded run used Chromium 159 on Apple M4.

All experimental policies shift references with copyWithin and assign the moved object at its destination. Copying uses a shallow slice before the shift. The state object and row objects retain identity. Read state.rows again after a move because an old array reference can become stale. The original mutableStore default still moves in place.

## Choosing a threshold

The Store-only sweep alternates opposite directions across the center of the list. Each list starts after two forced garbage collections outside the timer. The table brackets the crossover between always shifting in place and copying on every move with a 1,000-entry undo journal. Numbers are distances in rows.

| Length | In place faster or tied | First measured copy win | Trial hybrid threshold |
|---:|---:|---:|---:|
| 100 | 30 | 40 | 40 |
| 1,000 | 150 | 175 | 200 |
| 10,000 | 1,750 | 2,000 | 2,000 |
| 50,000 | 10,000 | 11,250 | 10,000 |

Use `mutableStore(state, 1000, hybridCopyAt)` to try copying at max(40, ceil(length / 5)). This is an approximate starting point. For rapid repeated moves, `mutableStore(state, 1000, burstPolicy())` copies on the first eligible move and then skips copying for 31 eligible moves. Short moves always stay in place. The counter belongs to one store and has no wall-clock reset. The interval is experimental.

## Validation with 10,000 rows

Median microseconds per move with history and synchronous DOM updates. Each sample runs 256 seeded pairs of moves at random starting positions. Local distances are 1–500. Mixed draws every tenth distance from 1–9,999 and the rest locally. Uniform draws all distances from 1–9,999.

| Distance mix | Current Pavlus | In place | Always copy | Hybrid | Burst |
|---|---:|---:|---:|---:|---:|
| Local | 16.758 | 10.215 | 15.371 | 10.137 | 10.176 |
| Mixed | 12.939 | 11.289 | 18.955 | 10.781 | 10.693 |
| Uniform | 17.705 | 19.082 | 22.852 | 18.857 | 15.879 |

Current Pavlus includes immutable Store and compiled diff with hints. The four prototype columns use the same operation-driven template. Store-only results in the JSON isolate array work. Four warmup rounds precede 15 measured rounds with rotating order. Quartiles describe round averages. The browser does no forced layout or paint in the timed loop.

Copying every long move can become expensive under sustained allocation. The burst policy was promising for rapid long moves. These tight loops do not establish an optimal interval for intermittent user input or other engines. No production behavior changes.
