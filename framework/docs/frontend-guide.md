# A row moves. Which component repaints it?

A list owns the **order** of its rows. Each row can own its **content**.
The key connects the two. A card can keep the same DOM nodes, receive a
reply and paint its own status even after its position changes.

Open the [compiler](../../docs/site/compiler/index.html) and
[composition](../../docs/site/composition/index.html) walkthroughs as you read.
Both work offline.

## How does a patch find the text?

Open [ID vs position](../../docs/site/compiler/text/index.html) and change Ann to Bob.
The vertical bar makes `User {name}` a text node next to the span.

```pavlus
p
  span Text
  | User {name}
```

In both versions, `diff(prev, next)` runs without a browser. The address
it returns tells the renderer how to find the original text node.

| | Pavlus patch renderer | Position experiment |
| --- | --- | --- |
| Patch | `{ op: "text", id: "3", text: "User Bob" }` | `{ op: "text", at: [0, 1], text: "User Bob" }` |
| Lookup | The [DOM plugin](../client/src/plugins/dom/mod.ts) uses the mounted node map. ID `"3"` is internal to this mount. | [`nodeAt`](../../docs/site/compiler/frontend/place.ts) walks from the root to its first child, then to that child's second node. |
| Cost | Register and remove IDs as nodes enter and leave. Resolve a text patch with one map lookup. | Keep a path in the patch. Walk one child index per level and account for earlier DOM changes. |

Both assign [`textContent`](https://developer.mozilla.org/en-US/docs/Web/API/Node/textContent)
on the **Text node**. Assigning it to the containing paragraph would replace
its children, including the span.

In **Insert a sibling**, the template inserts a user before a product.
The product keeps ID `"5"`. The [position compiler](../../docs/site/compiler/app/position.ts)
computes `[0, 2]` using the new state because the insertion runs first.
Removing the user changes that path back to `[0, 1]`.

In **Outside insertion**, an extra text node appears after the compiler
has planned the update. [`childNodes`](https://developer.mozilla.org/en-US/docs/Web/API/Node/childNodes)
includes text and comments and reflects the live order. The old path now
selects another valid text node. Checking its type would miss the mistake.
The ID still works here because the original object stays mounted.
Replacing that object would invalidate the saved reference too.

The [Nested rows experiment](../../docs/site/compiler/keys/index.html)
uses positions for keyed ranges and nested children. A row key matches data
across snapshots. Each parent counts the siblings before its child and
translates the child's local patch into a path from the mount. This requires
the renderer to control the subtree. A child updating independently still
needs a way to locate its current mount. Pavlus also has a
[direct renderer](../client/src/direct/generate.ts) that holds the node
reference and writes its `.data` field directly.

## One move and one edit

Open [Keyed lists](../../docs/site/compiler/lists/index.html) and select **Move + edit**.

Open **Keyed lists**, choose **Move + edit** and keep **1,000 rows**.
The template reads one field per row.

```pavlus
ul
  for row in rows key row.id
    li {row.name}
```

Start with IDs 1 through 1,000. Put the last row first and rename row 2.
Copy the array, then copy only the object that changes.

```ts
const rows = prev.rows.slice()
rows.unshift(rows.pop()!)
rows[2] = { ...rows[2], name: "Mira" }
const patches = view.diff(prev, { ...prev, rows })
```

The old state must stay intact. Mutating the original array can hide the
reorder from the list guard. Mutating a shared object can hide the old
name even when the array was copied. Plain objects and arrays are enough.

### What gets checked?

The counters below come from the [compiled example](../../docs/site/compiler/app/list.ts).
Each name comparison reads the old and new names.

| Input | Keys read, both lists | Matched rows | Shared objects among matches | Names compared | Patches |
| --- | ---: | ---: | ---: | ---: | --- |
| Same array, unchanged | 0 | 0 | 0 | 0 | none |
| New array, only reorder | 2,000 | 1,000 | 1,000 | 0 | 1 move |
| Move and rename | 2,000 | 1,000 | 999 | 1 | 1 move, 1 text |
| Same change with **Copy all rows** | 2,000 | 1,000 | 0 | 1,000 | 1 move, 1 text |

The new array tells the framework that **something** changed. Two arbitrary
snapshots cannot tell it **where** without inspecting the entries. The
generated loop reads both key sequences and checks the matched references.
Structural sharing saves the work inside the row. Displaying an index like
`{i}` changes this example. After the rotation all 1,000 position labels
must change. An outer dependency such as `selectedId` can also invalidate
a binding that reads it.

### Where does each decision live?

| Stage | Responsibility |
| --- | --- |
| [Parse](../client/src/template/parser.ts) | Turn the source into a syntax tree with a loop, its item, key expression and body. |
| [Analyze](../client/src/compiler/analyze.ts) | `nodeDeps` finds which names a subtree reads. `row` is local to the loop. `rows` is an input to it. |
| [Generate render](../client/src/compiler/emit/render.ts) | Mark the beginning and end of each keyed range so a row can own several nodes. |
| [Generate diff](../client/src/compiler/emit/diff.ts) | Emit the array and binding guards, key expressions and callbacks for the actual template. |
| [Plan changes](../client/src/runtime/helpers.ts) | `diffKeyedList` matches the two snapshots. It validates keys, removes missing rows, places new and moved rows from right to left, then calls `common` for each survivor. |
| [Apply](../client/src/plugins/dom/mod.ts) | The DOM plugin uses the marker IDs to move the existing range and the text ID to change the value. |

The template is compiled once. The item order only becomes known when
`diff(prev, next)` runs. A moved row can also change content, so `common`
still runs for it. Try **Move + edit same row**. Open **Patches** for the
actual addresses. In this template `#23` joins key `#2` with local text
node `3`. It means “the name in row 2”.

### Why does one move suffice?

With six rows the new order is `6 1 2 3 4 5`. Look up their old positions
using zero-based indices.

```text
new keys        6   1   2   3   4   5
old positions   5   0   1   2   3   4
                    └── keep in place ─┘
```

Rows left in place must appear in increasing order of their old positions.
Keep a [longest increasing subsequence](https://cp-algorithms.com/dynamic_programming/longest_increasing_subsequence.html).
Move the remaining rows before their next neighbor, starting from the right
so the neighbor is already available. Row 6 moves before row 1. This minimizes
the number of surviving **row ranges** moved. A range can contain many nodes.

Run `node framework/client/src/direct/bench.ts 1000 25` from the workspace
root to compare both renderers on a table. The benchmark includes a move
and edit in one update and checks that the two renderers finish with the
same HTML. Its jsdom timings exclude browser layout and paint.

The [shared order helper](../client/src/runtime/list-order.ts) ignores
insertions and skips the subsequence search when the survivors are already
ordered. For the patch renderer, matching takes linear space and linear
time for ordered survivors, with O(n log n) worst-case time for reorders.
These bounds cover order planning. Binding work and DOM changes depend on
what each row renders. The [direct renderer](../client/src/direct/runtime.ts)
uses the same helper on the unmatched middle and updates blocks directly.

Use stable, unique keys. The patch renderer converts keys to strings, so
`7` and `"7"` collide. The direct renderer keeps their types. Pick one
key type consistently. Index keys cannot preserve identity through sorting.

If scanning the list becomes expensive, keep its order separately from
the item map. Route a known content change to an individual keyed child
and let it paint locally. Reordering still requires the list owner. To
bound the number of mounted nodes, render a window of the rows. Skipping
an arbitrary reorder scan would require extra information such as an
explicit move operation from the producer.

## A message goes down and effects come back

Open [Capture and bubbling](../../docs/site/composition/index.html).
Choose **Save card** and **Card 7**. The [card handler](../../docs/site/composition/app/modules.ts)
is a pure function. Its contract is a local message and card state in,
an array of effects out. Parents own the names that depend on where the
card is mounted.

### Capture

The compiled button dispatches a message to the root. Each call to
`namespace` consumes the matching prefix and selects the corresponding
state. Capture here describes application routing, separate from browser
event propagation.

| Handler | Message ID | State visible to the handler |
| --- | --- | --- |
| App | `board.card.7.save` | `state` |
| Board | `card.7.save` | `state.board` |
| Card | `save` | `state.board.items["7"]` |

The board is one child with `key: "board"`. Cards use `each: "items"`, a
map indexed by the same key as the template. Use a single nonempty address
segment for each key. A dot separates segments. An absent key stops delivery
before the child runs, even if the parent supplies extra props. Try **Late
reply** after removal. Reusing the same key for a new instance would require
an additional request or generation check to distinguish stale replies.

### Bubbling

Read this table from the child back to the root. Each parent returns new
effects, leaving the child's values intact.

| Returned by | Store path | HTTP success reply | POST URL |
| --- | --- | --- | --- |
| Card | `status` | `saved` | `/save` |
| Board | `items.7.status` | `card.7.saved` | `/cards/7/save` |
| App | `board.items.7.status` | `board.card.7.saved` | `/api/board/cards/7/save` |

[`namespace`](../client/src/component/mod.ts) handles reply fields such
as `onSuccess` and `onError`, store paths and local DOM patch addresses.
The parent adds HTTP policy with `mapEffects`. The example prefixes both
request and cancellation IDs in the same way, so saving card 8 cannot
cancel card 7. A related pattern is
[Elmish's mapping of child commands to parent messages](https://elmish.github.io/elmish/docs/parent-child.html).

### Who actually performs the effects?

The [core](../core/src/app.ts) hands each effect to a plugin after the
root handler returns. A reply is a new message. The example uses the real
HTTP plugin with a simulated response, plus the real store and DOM plugins.
For a successful save there are four trips through the tree.

1. `save` starts a request and writes `Saving`.
2. `paint` carries the previous and next snapshots. Each scoped boundary
   selects the same slice from both. The card compares two card states.
3. `saved` returns to the same instance and writes `Saved`. A 503 routes
   to `failed` instead.
4. `paint` updates one text node. The child emits local ID `4`. The board
   expands the loop scope to `#7/24`. The app produces `/1#7/24`.
   Read the scopes from the [compiled templates](../../docs/site/composition/app/views.ts)
   instead of hard-coding those numbers.

### Which helper should I use?

| Need | Tool |
| --- | --- |
| Route to one child and scope replies | `namespace`, or a component's `children` entry |
| Give the child specific extra inputs | `props` for read-only values, or `select` for a derived state |
| Filter or reduce an incoming message | `mapMessage`. Ordinary payloads and event metadata otherwise pass through. Scoped `{ prev, next }` pairs are sliced automatically. |
| Apply app-specific policy to returned effects | `mapEffects`. Choose explicit rules for URLs, cancellation IDs and custom effect fields. |
| Give several handlers the same message and state | `compose`. It concatenates effects in registration order. |

For a large tree, keep the parent responsible for membership and order.
Let a child address only its own state and return local patches without
an explicit DOM target. An explicit target names an independent mount.
Store effects with no path need a separate policy if they operate on the
root state. These choices keep the child testable without mounting a parent.

The [list tests](../../docs/site/compiler/tests/list.test.ts) exercise
the generated functions. The [composition tests](../../docs/site/composition/tests/trace.test.ts)
also combine both cases. Start a save on the last card, move it to the
front and let the reply arrive. The same DOM node now shows **Saved** in
its new position. The other card still shows **Draft**.
