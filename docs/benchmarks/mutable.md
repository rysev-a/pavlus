# Mutable Store and operation-driven list updates

Run `node mutable.mjs` from `docs/benchmarks` with the repository and benchmark dependencies installed and Playwright Chromium available. This overwrites `mutable.json`. The table below describes the checked-in run on an Apple M4 with Chromium 159.0.8154.6.

## What changes

All three variants mount the same production-compiled `rows.pavlus` and use Pavlus DomPlugin. The harness directly invokes Store and DOM handlers to isolate update costs.

- **diff** uses the current createStorePlugin, trackChanges, takeChanges and compiled diff(prev, next, changes).
- **update** keeps createStorePlugin and sends successful writes directly to template.update(state, operations). A removal carries the removed key because it has already disappeared from state.
- **mutable** uses that same update function and mutates a single rows array. History holds writes and inverse operations. Inserted rows are copied to protect the journal. Undo sends the inverse operation through update.

The prototype in `mutable-list.js` hand-specializes the patch addresses for this exact template. It assumes unique numeric keys, string names, array paths for edits and removals, and either a batch of name edits or a single structural operation per commit. Other templates, missing operations, reordered consumers, derived lists and arbitrary nested objects require further work. Store specialization and differences in validation also contribute to these timings.

## Median microseconds per commit

10,000 rows, history capped at 1,000 entries. Lower is faster.

| Workload | diff | update | mutable |
|---|---:|---:|---:|
| Edit middle name | 1.768 | 1.553 | 0.215 |
| 16 separate sets, one DOM commit | 24.479 | 23.438 | 2.708 |
| Move between first and last | 5.229 | 7.344 | 6.523 |
| Alternate middle insert and removal | 84.250 | 40.292 | 12.625 |

The biggest edit savings came from changing Store. The 16-write case copies the array for each immutable set. A single recipe write would be a different workload. For insertion and removal, changing the rendering contract alone also helped.

Move timings with history varied widely. The middle half of diff samples spanned 4.79–7.70 µs. With history disabled, moves cost 1.82 µs for diff and 6.33 µs for mutable. Store alone measured 1.41 and 6.11 µs respectively. Moving many elements in place still incurs a cost.

## Measurement

Each trial rotates mount order and each round rotates execution order. Three trials each have five warmups and fifteen measured rounds. Each sample averages a timed group of commits. The JSON reports the median and quartiles across 45 samples for 100, 1,000 and 10,000 rows with history disabled and enabled. Store-only trials skip change tracking and DOM updates. Move and splice timings are per individual operation in a round trip.

Timings include synchronous writes, patch generation and DOM mutation in the browser. Setup, command construction, dispatch, layout, paint and verification are outside the timed interval. These are microbenchmarks, not frame times.

Before timing, the harness checks state and DOM against an independent model after each commit, including every move on six rows, insertions at every position, edits and removals through an empty list. It checks retained node identity and undoes the entire mutable journal. Timed runs also compare final state and markup between variants after every workload.
