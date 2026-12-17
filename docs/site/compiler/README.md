# How Pavlus compiles a template

Five pages explore the Pavlus compiler.

- [Slides](index.html). Small templates as presentations, one idea per step, and the
  same letters fly from the first slide to the last:
  1. `p Hello, {name}`: the string, its symbols, the chunks, the tokens, the
     data, the function and its update.
  2. A `span`, a `|` text and an `a` side by side in one `p`
     (`#lines-template-1`). Which boxes the lines make, which of them read the
     data, how one patch changes one text and leaves the rest of `p` alone, and
     what changes when the blank stands in the span, the link or its address.
  3. What an id is (`#id-template-1`): where the number of a box is written
     down, from the AST to both functions, and the notebook of the DOM plugin
     that joins it to a real node.
  4. An `if` between a span and a text (`#if-template-1`): the two markers that
     keep its place, and the order each change of the data makes.
  5. An experiment, updates without ids (`#place-idea-1`): `app/position.ts`
     compiles the same templates to a `render` without ids and a `diff` whose
     orders say where a node stands, `{ op: "text", at: [0, 1], … }`, with
     every way an `if` can go written out. The same compiler handles keyed
     lists and nested components in the **Nested rows** walkthrough.
     `tests/position.test.ts` carries out the orders of random changes and
     compares the page with a fresh render, its own and the one of pavlus.
- [Compiler diagrams](details/index.html). Ten lessons from a static element to a keyed list
  of child templates; "Write your own" does the same with any template.
- [`/text/`](http://localhost:5198/docs/compiler/text/) compares the same update by ID and
  by position. Try **Insert a sibling**, then **Outside insertion**. The first
  insertion is part of the diff. The second comes from a script outside the
  renderer. Inspect **Patches** for the addresses and **Lookup** for the code
  that writes to the node. **Show result** jumps to the final DOM.
  The [plan](app/text.ts) uses the templates from slides 3–5. The
  [browser trace](frontend/text-trace.ts) mounts both versions, applies their
  patches and checks whether each write reached the original text node.
- [`/lists/`](http://localhost:5198/docs/compiler/lists/) follows a keyed list through
  parsing, rendering, diffing and DOM updates. Try **Move + edit** with
  1,000 rows, then turn on **Copy all rows**. Compare the number of names
  checked with the number of patches. The [example](app/list.ts) counts
  calls to the compiled template's helpers. The [page](frontend/lists.ts)
  also checks every surviving DOM node, including rows hidden in the diagram.
  See the [frontend guide](../../../framework/docs/frontend-guide.md) for the
  order algorithm and the [composition example](../composition/README.md)
  for painting a single keyed child.
- [`/keys/`](http://localhost:5198/docs/compiler/keys/) follows a text patch from Label
  through Card to Board. Try **Move + edit same row**, then **Expand + edit**.
  Click a component path or a DOM operation to jump to its step. The
  [browser check](frontend/key-trace.ts) compares the actual nodes of all
  surviving cards and checks the final DOM against a fresh render.

```
npm run docs:dev
npm run docs:test
npm run typecheck -w @pavlus/docs
npm run docs:build
```

## How the pages use Pavlus

Each HTML file loads a small TypeScript entry point. Vite compiles the
`.pavlus` templates. [mount.ts](../shared/mount.ts) connects each page to
the DOM, store and time plugins. Slides and diagrams also use the router
plugin to keep the current step in the URL. The five entry points preserve
direct links when the site is served from a subdirectory.

To follow one interaction, open [Nested rows](frontend/keys.pavlus) and
find the `+Timeline#timeline` child.

1. The [slider](../shared/timeline.pavlus) sends `scrub`. Its parent receives
   `timeline.scrub` with the input value in `message.event.value`.
2. [playback](../shared/walkthrough.ts) selects the step and source tab. It
   returns a store effect and cancels any pending timer.
3. `paintOnWrite` requests a `paint` message after the store changes. The
   page compares the previous and next snapshots with the compiled
   `view.diff`, then sends the patches to `DomPlugin.update`.
4. The [page selector](frontend/keys.ts) supplies the row positions, SVG
   paths and selected operation. [Listing](../shared/listing.pavlus) renders
   the source as text, with keys for lines and tokens.

Changing the scenario or list size runs an experiment against a detached
DOM. Scrubbing reuses the captured frames. The [slide plugin](frontend/slide-stage.ts)
and [diagram plugin](frontend/diagram-stage.ts) keep the moving scenes,
live example nodes and browser measurements outside application state.

The browser test covers the decks, compiler diagrams and template editor.
The [shared browser checks](../shared/check-guides.ts) cover the walkthroughs
and the composition diagram in the same test run.

## Calculating DOM positions for keyed rows

[Board, Card and Label](app/keys.ts) are compiled separately. A parent
supplies its child views by local import name, for example
`compilePlaces(source, { components: { Card: card.view } })`. Each view has
three pure functions.

| Function | What it returns |
| --- | --- |
| `render(state)` | An array of elements and text nodes to build |
| `size(state)` | The number of top-level siblings, including zero for an empty fragment |
| `diff(prev, next)` | Ordered text, insert, remove and move operations with local child indices |

Use unique string or finite number keys within each loop. Keep both snapshots
intact and share unchanged rows. [The list helper](app/ranges.ts) matches keys
in temporary maps, removes missing rows from the right and moves surviving
ranges using their old widths. A move destination is measured **after** lifting
the range. The helper then walks left to right, inserting new rows and applying
local changes. Earlier siblings now have their new widths.

For four rows the last Card occupies children 4 and 5 of `main`. Moving it
to the front puts its article at child 1, just after the heading. The patch
from Label at `[0, 0]` becomes `[0, 0, 0]` inside Card. Card has no wrapper, so
its first index is added to the start of the row. The final path is
`[0, 1, 0, 0]`. The browser walks `childNodes` on each operation. It stores
no per-row lookup table or comment markers.

This experiment supports text, elements with fixed attributes, conditionals,
keyed loops and statically named components. The renderer must own the subtree
and apply operations in order. External edits can invalidate a path. Events,
changing attributes, dynamic component selection and outlets remain outside
the experiment.

## The slides

| File                                                    | What it does                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `app/hello.ts`, `app/lines.ts`, `app/ids.ts`            | the templates taken through the compiler, and the lines of it we show |
| `app/slides.ts`, `app/{lines,id,if,place}-slides.ts`    | the steps: a title, a sentence and a scene as a string of HTML        |
| `app/deck.ts`, `app/memory.ts`, `app/decks.ts`          | the pieces of the scenes, the picture of the notebook, the list       |
| `frontend/morph.ts`                                     | moves the last scene into the next one                                |
| `frontend/slides.ts`, `frontend/slides.pavlus`            | deck navigation, playback, deep links and the controls               |
| `frontend/slide-stage.ts`                               | keyboard and swipe input, moving scenes and the live examples          |
| `frontend/live.ts`, `frontend/memory.ts`                | real pages: the browser counts the changes; the notebook is shown     |
| `app/position.ts`, `app/ranges.ts`, `frontend/place.ts` | the positional compiler, fragment operations and DOM updates |

A scene says what can move: `data-g` is the number of a symbol in the template
and `data-at` its place, `data-k` is a box, `data-t` any other text. `Morph`
finds the same symbol in the last scene and lets it fly from there, so a slide
needs no animation code of its own.

The slides show lines of the parser and of the generated code, with `…` where
something is left out. `tests/slides.test.ts` looks every line up in the
sources and in the output of the compiler.

## One trace, five diagrams

Nothing on `/details/` is drawn by hand. The real compiler runs in the browser and
`app/` records what it does:

| File         | What it records                                                              |
| ------------ | ---------------------------------------------------------------------------- |
| `scan.ts`    | which characters of a line filled which field of which node, and the tokens  |
| `emit.ts`    | for each line of generated code: its node, its field, its part of the update |
| `run.ts`     | a run of `diff`: values, answers of the guards, list operations, patches     |
| `unit.ts`    | one template with all of that next to its AST and `nodeDeps`                 |
| `tour.ts`    | the steps, their words, and at which step each piece appears (`born`)        |
| `lessons.ts` | the templates, the state changes and the main ideas                          |

A step is not a picture. Every piece has a key, and a diagram draws what is
born by now as a string of HTML. `frontend/stage.ts` compares two drawings by
key and animates the difference, so going back works like going forward.

| Diagram (`app/views/`) | Best for                                                             |
| ---------------------- | -------------------------------------------------------------------- |
| Conveyor               | following one piece from the text to a patch                          |
| Tree                   | the AST growing, the reads climbing, the update walking down          |
| Wires                  | which state field can change which place (press a field)              |
| Forms                  | the types of the nodes and the patterns of the code, with their blanks |
| Map                    | every line and every stage at once (press a cell to go there)         |

The parser keeps no chunks: it writes straight into the AST. `scan.ts` repeats
its walk to remember them, so `tests/trace.test.ts` takes the lessons and the
templates of the compiler fixtures, the ui-kit and the rubik app, reads every
chunk again and compares it with the field in the real AST.
