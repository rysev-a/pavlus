# pavlus

For server-rendered pages driven by WebSocket updates, see [live pages](src/live/README.md) and the [Orbit example](../../applications/orbit/README.md).

A framework where **application code is 100% pure functions** and all dirty work
(DOM, HTTP, time, storage, logging, routing) lives in plugins.

```
DOM event / HTTP reply / timer / WS frame
        │  plugins turn the outside world into messages
        ▼
  core:  app(message, state) → effects[]      ← pure, deterministic
        │  effects are plain data
        ▼
  plugins: dom · store · http · ws · time · logger · router · yours
```

How it works, with diagrams and a glossary: [docs/architecture.md](../docs/architecture.md).
See [ROADMAP.md](./ROADMAP.md) for status and design decisions.

## Create an app

Use Node.js 24. After `npm ci` in the Pavlus checkout, run `npx pavlus new` to choose a project name and starter. To skip the prompts, pass both on the command line.

~~~sh
npx pavlus new my-app --fullstack
cd my-app
npm run dev
~~~

| Option | Starter | Try it |
| --- | --- | --- |
| `--frontend` | Vite, template, store and DOM plugin | Click **Read a page** to increment the counter. |
| `--backend` | Node.js HTTP server | Open the printed URL for `GET /api/hello`. |
| `--fullstack` | Browser and Node.js API on one port | Click **Say hello** to fetch and display the server response. |

Use `--type frontend`, `--type backend` or `--type fullstack` in scripts. With `--defaults`, missing options default to `my-app` and `frontend`. In a non-interactive shell, supply a name or use `--defaults`.

- `--directory ../my-app` writes to a new directory. Existing paths are left untouched.
- `--dry-run` lists the files without writing or installing anything.
- `--skip-install` defers installation. Run `npm install` in the app before starting it.

Each project links to the current checkout using relative `file:` dependencies. Keep those paths intact. Run `npm test` for the starter test, `npm run typecheck` to check TypeScript and `npm run build` followed by `npm start` to try the production build.

## Child lifetimes and typed replies

A child can use a short local ID such as `save`. Both `Component.children` and
`namespace` keep sibling requests independent. The parent still controls the
child's state and can change URLs in an effect postprocessor.

```ts
import { createApp, defineHandlers, namespace } from "@pavlus/client";
import { createHttpPlugin, httpEffector as http, type HttpEffect } from "@pavlus/client/plugins/http";
import { createStorePlugin } from "@pavlus/client/plugins/store";

type Events = { save: void; saved: { status: number; data: unknown }; failed: { error: string } };
type Card = { id: number };

const card = defineHandlers<Events, Card, HttpEffect>({
  save(_message, state) {
    return [http.request({
      id: "save", method: "POST", url: "/cards/" + state.id,
      concurrency: "first", onSuccess: "saved", onError: "failed",
    })];
  },
  saved() { return []; },
  failed() { return []; },
});

const app = createApp({
  plugins: {
    store: createStorePlugin({ cards: { 7: { id: 7 }, 8: { id: 8 } } }),
    http: createHttpPlugin(),
  },
  app: namespace("card", card, { each: "cards" }),
  onDiagnostic: event => console.warn(event),
});
app.dispatch({ id: "card.7.save" });
app.dispatch({ id: "card.8.save" });
```

The two replies arrive at `card.7.saved` and `card.8.saved` in completion order.
Removing a keyed row, leaving a route, or detaching a child ends its lifetime.
For conditional children set `active: state => state.visible`. For a custom
lifecycle call `app.releaseScope("card.7")` to end that instance and its
descendants. The next invocation gets a fresh lifetime. Preserve existing
effects with `{ ...effect, url }` when rewriting them in the parent.

The component host drops replies from closed children. Import `lifetimeOf`
from `@pavlus/client` and read `lifetimeOf(dispatch)` for the child scope and signal.
Removing a dynamic plugin calls its `dispose()` hook. Use that hook to cancel
the plugin’s own work. Saved dispatch functions remain callable.
Use the signal for cleanup and as the key for child-owned resources. See
[HTTP concurrency](../docs/plugins/http.md), [WebSocket topics](../docs/plugins/ws.md)
and [timers](../docs/plugins/time.md). The same ownership rules apply to
geolocation watches, canvas frame loops and pointer listeners, online and
service worker observers, and loaded audio and video tracks. Keep a resource
at the application level if multiple children need the parent to control it.

`defineHandlers` checks the local message table, payloads, effect types and reply
names. Passing the table directly to `createApp` also types `dispatch` and
`perform`. Network data still needs runtime validation. With `onDiagnostic`
enabled, a missing method or table entry reports the message ID and the
originating effect when available. Plain functions may intentionally return
`[]`, so this check only applies when the runtime can observe handler lookup.
The HTTP plugin also reports conflicting policies or an implicit replacement
from a different handler in the same scope.

### Custom plugin replies

Declare the fields that contain reply message IDs on the plugin itself.

```ts
import { definePlugin } from "@pavlus/client";

const upload = definePlugin({
  replies: ["onProgress", "onSuccess", "onError"],
  handle(effect, dispatch) {
    if (typeof effect.onProgress === "string")
      dispatch({ id: effect.onProgress, payload: 0 });
  },
});
```

Install it in `plugins` or with `app.use("upload", upload)`. If `card.7` returns
`{ plugin: "upload", type: "start", onProgress: "tick" }`, the plugin receives
`card.7.tick`. The list replaces the fallback reply names for this plugin in
this app. Empty lists disable prefixing. Standalone handler calls have no
installed plugins and use the built-in conventions.

Use immutable updates for scoped state. A write to `board.title` skips the
lifetimes under `board.cards` when the cards object is shared. Replacing the
collection checks its active scopes. Custom predicates and selectors can read
other fields, so they keep the full lifetime check.

## Template language

Indentation based, pug/slim style, compiled by a Vite plugin into two pure
functions: `render(state)` and `diff(prev, next)`.

```pavlus
nav.top-menu
  ul
    for item in topMenuItems key item.id          // key is optional, defaults to index
      li.top-menu__item(class:active=item.active)  // class:name=cond toggles a class
        a.top-menu__link(href=item.url @click=open(item.id)) {item.title}

main
  h1.header-1#page-title Pavlus framework
  if hasTabs
    for tab, i in tabs key tab.id
      a.tab(@click.prevent=switchTab(i)) {tab.title}
  else if loading
    | Loading...
  else
    | Nothing here
```

| Feature         | Syntax                                                                                                                                                |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Element         | `tag.class#id(attr=expr attr2="text {expr}" flag)`; tag defaults to `div`                                                                             |
| Text            | inline after the element, `\| text` lines, `{expr}` interpolation (`\{` escapes). Consecutive text lines are joined with a newline (a space in HTML)  |
| Attribute value | `name=path` or `name=literal`, `name="str {expr}"`; `false`/`null` removes the attribute, `true` renders it empty |
| Class toggle    | `class:active=cond`                                                                                                                                   |
| Event           | `@click=msg`, `@click=msg(arg)`, `@submit.prevent=save`, `.stop` modifier; dotted ids like `users.remove`                                             |
| Condition       | `if expr` / `else if expr` / `else`                                                                                                                   |
| Match           | `match expr` followed by indented literals or paths, with an optional final `_` fallback |
| Loop            | `for item in list [key expr]`, `for item, index in list`                                                                                              |
| Child view      | `import Row from "./row.pavlus"` at the top, then `+Row#row(id=item.id ...list)` (static); `+{expr}#name(props)` when the view is a value (dynamic)   |
| Routed child    | `+outlet`: renders the child the component's `routing` table selects for `state.route` ([docs/routing.md](../docs/routing.md))                         |
| Comment         | `// to end of line` (only after whitespace, so `http://` is safe)                                                                                     |

Use `match` when one value chooses the layout. Pavlus compares cases in
order with `===`. The first match wins. If no case matches, Pavlus renders
the `_` branch or leaves the block empty when you omit it.

```pavlus
match user.role
  "admin"
    strong Administrator
  "moderator"
    span Moderator
  "customer"
    span Customer
  response.user_role
    p Same role as {response.name}
  _
    p Unknown role
```

Quoted labels are strings. An unquoted path like `response.user_role`
reads the current state. Changing `response.name` while the same case is
active updates just the text. A role change can select a different branch.

Expressions read null-safe paths or literals. A name refers to a loop
variable or the input state. Compute conditions and filtered lists in
[component code](../docs/philosophy.md). For example, pass both snapshots
through the same function before calling `diff`.

```ts
function viewModel(state: State) {
  return { ...state, hasTabs: state.tabs.length > 0 };
}
```

**Events are messages, not functions.** `@click=removeUser(user)` renders as
the data `{ id: "removeUser", payload: user }`. One argument becomes the
payload, several become an array. The DOM plugin adds `event: { type, value,
checked, key }`. Because handlers are data, `diff` can compare them by value.

## Typed templates

Set `allowArbitraryExtensions` in tsconfig and use `pavlus({ types: true })`
in Vite for native `.pavlus` views. Each compiled view gets an adjacent
`*.d.pavlus.ts` declaration. Run `npx pavlus types` from the app directory to
generate all declarations before opening the editor. Use `npx pavlus check`
in CI to regenerate them and typecheck the app and template expressions.
Both commands accept explicit template paths. Use Node 24 and the project's
TypeScript installation.

### Pass a model through an event

Save this as `users.pavlus`.

```pavlus
for user in users key user.id
  button(@click=edit(user)) {user.name}
  button(@click.stop=remove(user.id)) Delete
```

The compiler infers a row with an `id` and a displayable `name`. Supply your
own `User` to retain the numeric ID and any additional fields in the handler.
The named `template` and the default export refer to the same compiled view.

```ts
import { Component, type Click } from "@pavlus/client";
import { template, type Props, type Handlers } from "./users.pavlus";

export type User = { id: number; name: string; email: string };

class UsersViewProps implements Props<User> {
  users: User[] = [];
}

export class Users extends Component<Props<User>> implements Handlers<User> {
  override view = template;

  edit({ payload }: Click<User>) {
    return [{ plugin: "editor", type: "open", email: payload.email }];
  }

  remove({ payload }: Click<number>) {
    return [{ plugin: "users", type: "remove", id: payload }];
  }
}

const data = new UsersViewProps();
template.render(data);
```

The sample effects assume application plugins named `editor` and `users`.
A plain object with `satisfies Handlers<User>` also gets autocomplete for
`message` and `state`. Use `Handlers<User, State>` when a component receives a
different state from the props it renders.

| Template binding | Type in the handler |
| --- | --- |
| `@click=edit(user)` | `Click<User>` carries the original object |
| `@click=remove(user.id)` | `Click<number>` carries the ID |
| `@click=pick(user, i)` | `Click<[User, number]>` carries a tuple for loop index `i` |
| `@input=rename(user)` | `Input<User>` carries the user and reads the new text from `event.value` |
| `@change=filter("category")` | `Change<"category">` carries the field name |
| `@click=refresh` | `Click` has no payload |

For other event names use `DomMessage<"keydown", User>`. The DOM plugin supplies
an event snapshot. A shared handler gets a union of the event and payload
pairs bound in the template. Use `Parameters<Handlers<User>["edit"]>[0]` to
derive the exact message type from the template.

Text positions such as `{user.name}` accept `TextValue`, which is
`string | number | boolean | null | undefined`. The renderer shows empty text
for `false`, `null` and `undefined`. An event argument keeps its original type.
For large immutable lists, pass a stable ID when the handler can look up the
current row. Replacing a row object then leaves that event binding unchanged.

### Check the application contract

For inferred props the generic arguments follow the first use of each
top-level object, collection or event argument. A collection argument names
its item type. Omit a type argument to use the shape inferred from the
template. Unconstrained leaves default to `unknown`.

To check bindings against an existing application, add `users.contract.ts`
beside the template. For example, export the following types from your
component module and reference them in the contract.

```ts
import type { User, Users } from "./users.ts";
export type State = { users: User[] };
export type Handlers = Users;
```

The contract supplies the defaults. Only fields used in event arguments
need generic slots when a contract provides the model. The older
`TemplateState`, `TemplateMessages` and `TemplateHandlers` exports remain
available for payload-based tables and `defineHandlers`.

A contract can use `typeof someTypedHandler` for a `defineHandlers` function
or specify an explicit table for a plain function. Include parent-handled local
names in the contract. Component wildcard names such as `"filter.*"` are
supported. The checker reports the template line for failed property lookups,
text values, DOM event bindings and props passed to statically imported child
views. Dynamic view choices still need runtime tests. See
[Stockroom's editor contract](../../applications/stockroom/frontend/editor.contract.ts).

## Drag and drop a keyed list

Wrap a list that already handles `paint` and uses the DOM and store plugins.

```ts
import { withListDrag } from "@pavlus/client";

const sortable = withListDrag(list, "rows");
```

Pass `sortable` as the app or mount it as a child. Give each direct row the
same unique string or number ID used by the loop.

```pavlus
ol(@reorder=reorder)
  for row in rows key row.id
    li(draggable="true" data-drag-key=row.id)
      span {row.name}
      button(type="button" data-drag-step="up") Move up
      button(type="button" data-drag-step="down") Move down
```

Dropping a row moves it to the target's index. The optional buttons work
with a keyboard or touch. Both send `reorder` with `{ fromKey, toKey }` as
strings. The wrapper resolves the current indices in `state.rows` and returns
one `store.move` effect with a `paint` reply. Other messages reach the list
as usual. No drag state is needed in the parent.

Use `[data-dragging]` and `[data-drop-target]` for visual feedback.
To change message names, use `withListDrag(list, "rows", { message: "sort", onSuccess: "draw" })`
and `@reorder=sort`.

## How update works

`diff(prev, next)` is generated per template and returns **patches as data**
(`text`, `attr`, `rmAttr`, `handler`, `insert`, `clear`, `clearChildren`, `remove`, `move`).
For every subtree the compiler knows which state it reads, so unchanged
subtrees are skipped with `===` checks, hidden items (`if user.isVisible`) cost
nothing, and `if` flips mount from `next` only or unmount from `prev` only.

> State must be treated as immutable (the store plugin does this). `diff`
> trusts `===`: mutating an object in place hides the change.

Use unique, stable keys for rows. Both render and diff compare keys as
strings, so `7` and `"7"` refer to the same row. Duplicate keys report the
loop line and both positions. Reuse unchanged row objects to skip their
field comparisons even when they move.

For templates with no component embeds or outlets, each patch carries an
`at` path of zero-based child node positions from the mount. Text nodes and
markers count too. The compiler calculates sibling offsets from state.
The DOM plugin resolves the endpoints of each group of row moves, inserts
and removals before applying the group. Edits then use the new positions.
This preserves the original elements when a row moves and changes at once.

Pavlus assumes it owns the rendered children. External changes to their
order or count invalidate positional paths. Embedded views, outlets and
older templates still use node labels for compatibility. The plugin looks
these up on demand instead of keeping a node registry.

When a loop owns all children of its parent, emptying the list produces a
single `clearChildren` patch. Production builds check the two list lengths
before reading any keys. The DOM plugin retires the list’s listener
scope, then calls `replaceChildren()`. The browser still has to
detach the nodes. If the loop shares a parent with other content, the
compiler keeps using row boundaries to preserve those siblings.

Development builds validate the discarded keys for duplicates. Vite selects
the mode automatically. Direct calls to `compileTemplate` and `compileToView`
keep the checks by default. Pass `{ production: true }` to enable the shortcut.
Both modes check new keys when rendering or filling a list.

### Commit a handler's writes together

Use `compileApp` once per root mount when a handler should display its final
state after all its synchronous effects. The setup step builds a dispatch
table from the declared handlers and wraps just the names listed in
`render`. Handlers remain ordinary functions you can call in a test.

```ts
import { compileApp, createApp } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./rows.pavlus";

const plan = compileApp({
  initial: { rows: [{ id: 1, name: "Ada" }, { id: 2, name: "Ben" }] },
  view,
  handlers: {
    promote: () => [
      store.move("rows", 1, 0),
      store.set("rows.0.name", "Benjamin"),
    ],
  },
  render: ["promote"],
});
const app = createApp({ ...plan, mount: "#app" });
app.dispatch({ id: "promote" });
```

The resulting effect order is `store.move → store.set → dom.commit`. The
DOM plugin compares the last rendered state and the current state once.
The store can pass up to 64 explicit change hints. Unsupported combinations,
recipes and undo fall back to snapshot comparison. An unchanged state skips
the diff. Each store write keeps its own history entry unless you configure
`history: { maxHistory: 0 }`.

The commit runs before queued replies and state observers. A handler with
no effects skips the commit. If an earlier effect throws, its successful
writes remain committed and the DOM catches up on the next commit.
An HTTP response is a separate message. Include the response handler in
`render` if it updates the screen. Existing success messages still run.

Use one rendering strategy per mount. Keep explicit paint replies for
components that own their own patches or need intermediate states.
To control effect order yourself, return `DomPlugin.commit()` from a
handler outside the render list. For example, put the commit before a
focus effect targeting a newly inserted input.

### Compile application handlers at build time

Enable application compilation in Vite with Rolldown 1.2.16 or later in
the 1.x series available to the build. Use `applications: true` for code
generation alone, or inspect the paths during the build.

```ts
import { pavlus } from "@pavlus/client/vite";

export default {
  plugins: [pavlus({
    applications: {
      onAnalysis(file, handlers) {
        console.log(file);
        console.table(handlers);
      },
    },
  })],
};
```

Continue writing pure `(message, state) => effects` handlers. For literal
`compileApp` tables and literal `render` lists the compiler generates a
switch and binds handlers once per mount. Dynamic declarations keep the
runtime planner. Direct subclasses of `Component` get an exact method
switch with the usual fallback for wildcard and inherited methods.

The report lists possible reads of the second parameter and store writes
relative to each handler's local state. For example, a handler returning
`[store.set("count", state.count + 1)]` reads and writes `count`. A path
like `rows.*.name` has a computed index. A lone `*` can mean a whole-state
operation or an unresolved path. The pass follows simple local helpers.
Imported functions, aliasing, closures and arbitrary effect construction
can hide dependencies. Treat the results as a guide to the source. DevTools
shows the actual execution. Only explicit `render` entries schedule commits,
and the store supplies the actual changes for each diff.

### Field-specific template updates

The Vite application compiler sends candidate writes to directly imported
`.pavlus` templates. For a handler returning
`[store.set("user.name", message.payload)]`, a template containing
`p {user.name}` and `p {user.bio}` can skip the second expression even
though the enclosing user object changed. Replacing `user` checks both.
A parent object used as a click payload also depends on its descendants.

Generated guards use up to 31 candidate paths per module. Only complete
write hints from the matching snapshot pair select guards. Unrecognized
writes and snapshots use the original comparison. Loops retain keyed
reconciliation. The compiler keeps structural branches and DOM positions
intact. A custom selector may derive additional fields, so pass hints only
to views consuming that same state directly.

`compileApp` forwards writes to the DOM commit automatically. With a
custom paint handler, take `prev`, `next` and `changes` from the same
`StorePaint<S>` payload and call `view.diff(prev, next, changes)`.
Merge and draft replies include written keys. A draft followed by a
direct commit still falls back to snapshot comparison.

### Reading the compiled code

Compiled templates are plain, readable JavaScript, in dev as well as in the
bundle (Vite minifies only production builds). Open a `.pavlus` module in
DevTools' Sources (`users-list.pavlus?import`) to see `render` and `diff`:

- Variables are named after the template: `userList`, `prevUserKeys`,
  `liChildren`, `prevClass` (a number is added only where two names share a JS
  block).
- `// line 12: <li.users__item> (reads: user, selectedId)` comments say which
  template line a block comes from and which state it depends on (the guard
  right below is the dependency check).
- The helpers (`toText`, `diffKeyedList`...) are imported once from
  `@pavlus/client/runtime`; they are not repeated in every module.
  Change the module with `pavlus({ runtime: "..." })`.
- There is deliberately no source map: DevTools shows the generated code, not
  the template.

## Usage

```ts
// vite.config.ts
import { pavlus } from "@pavlus/client/vite";
export default { plugins: [pavlus()] };
// pavlus({ runtime: "..." }) changes where compiled templates import their helpers from
```

```ts
import { Component, createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import view from "./dashboard.pavlus";

class Dashboard extends Component {
  view = view;
  // handlers: pure, no Date.now(), Math.random(), fetch, DOM...
}

createApp({
  app: new Dashboard(),
  plugins: { store: createStorePlugin({/* initial state */}), dom: new DomPlugin() },
  mount: "#app", // renders the view here; `mounted` is the first message
});
```

The [Projects example](../../applications/flow-example/README.md) follows
a click through the HTTP plugin, a Node.js route and PostgreSQL. On the way
back, the store sends the requested success message with `origin: "store"`
and a `{ prev, next }` payload. The component diffs its slice and hands the
patches to the DOM plugin.

## Plugins

Plugins do everything with side effects; the application only returns effects.
Each plugin has a doc in [`docs/plugins`](../docs/plugins/main.md):

| Plugin           | Effects                                                                                                                                                                                                                                                                                                                                                      | Doc                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `plugins/dom`    | `mount`, `unmount`, `update`, `focus`, `blur`. `update(patches, target?)` applies what a component's view diff computed — the plugin never diffs or reads the state. A child's patches are scoped to its embed as they bubble up; without a target they belong to the one mount. Owns all listeners; hydrates a server render ([docs/ssr.md](../docs/ssr.md)) | [dom](../docs/plugins/dom.md)       |
| `plugins/store`  | `set`, `merge`, `remove`, `update` (each answers `onSuccess` with `{ prev, next }` when the change landed), `undo`, `restoreTo`. Every change is recorded with a `restoreEffect`                                                                                                                                                                                       | [store](../docs/plugins/store.md)   |
| `plugins/http`   | `request` (child-local `id`, concurrency, debounce), `cancel`, `settled()`                                                                                                                                                                                                                                                          | [http](../docs/plugins/http.md)     |
| `plugins/ws`     | `connect`, `subscribe`, `unsubscribe`, `send`, `close`                                                                                                                                                                                                                                                                                                                | [ws](../docs/plugins/ws.md)         |
| `plugins/time`   | `now`, `setTimeout`, `setInterval`, `cancel`, `cancelAll` (by timer id)                                                                                                                                                                                                                                                                                      | [time](../docs/plugins/time.md)     |
| `plugins/logger` | `log`                                                                                                                                                                                                                                                                                                                                                        | [logger](../docs/plugins/logger.md) |
| `plugins/canvas3d` | `render` a scene of polygons and an orbit camera: perspective, back-face culling and depth sort, drawn through the `canvas` plugin ([README](./src/plugins/canvas3d/README.md)) | [canvas3d](./src/plugins/canvas3d/README.md) |
| `plugins/router` | `listen`, `navigate`, `back`, `forward`                                                                                                                                                                                                                                                                                                                      | [router](../docs/plugins/router.md) |

Build effects with each plugin's **effector** instead of writing the objects by
hand:

```ts
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { loggerEffector as log } from "@pavlus/client/plugins/logger";

class Users extends Component {
  load() {
    return [
      store.set("status", "loading"),
      http.request({
        id: "users",
        url: "/api/users",
        onSuccess: "loaded",
        onError: "failed",
      }),
      log.info("loading users"),
    ];
  }
}
```

A plugin is `{ name, init?, handle(effect, dispatch), dispose? }`;
`dispatch(message)` feeds results back. Effects needing an answer carry the
message id to reply with (`onSuccess`, `onError`, `replyTo`...). See
[docs/plugins/main.md](../docs/plugins/main.md) for the model and for writing your
own.

## Components

A component is **a function, or an instance of a class that extends
`Component`**. Every method of the class is the handler of the message with that
name, so there is no `switch`:

```ts
import { Component, type Message } from "@pavlus/client";

class UsersList extends Component<UsersState> {
  view = view; // import view from "./users-list.pavlus"
  load() {
    return [store.set("status", "loading"), request()];
  }
  loaded(msg: Message) {
    return [store.set("items", msg.payload.data)];
  }
  remove(msg: Message, state: UsersState) {
    return [
      store.set(
        "items",
        state.items.filter((u) => u.id !== msg.payload),
      ),
    ];
  }
  _helper() {
    /* `_name` and `#name` are never messages */
  }
}
export const usersList = new UsersList();
```

- Handlers are `(message, state, ctx) => Effect[]`. TypeScript does not infer the
  parameters of class methods, so annotate them (`Message`, your state,
  `ComponentCtx`), or declare a typed field: `load: Handler<UsersState> = (msg, state, ctx) => ...`.
- `createApp({ app })` takes the instance. A plain object, or a class that
  does not extend `Component`, is refused with an error that says what to
  write. `createApp({ mount })` renders its view.
- Never messages: `view`, `children`, `routing`, `dispatch`, names starting with
  `_`, `#private` members and what every object has. A subclass can override a
  handler and call `super`.
- The instance is shared by every message: keep it free of mutable state (purity
  is the author's responsibility).

### Wildcard message handlers

A function can test `message.id.startsWith("store.updated.products.")`.
A class can express the same prefix as a method name. Here the application
chooses the store's success message and decides when to mark itself dirty.

```ts
class Products extends Component {
  rename({ payload }: Message) {
    const { id, title } = payload as { id: number; title: string };
    const path = `products.${id}.title`;
    return [store.set(path, title, { onSuccess: `store.updated.${path}` })];
  }

  "store.updated.products.*"() {
    return [store.set("dirty", true)];
  }
}
```

Changing product 5's title sends `store.updated.products.5.title`. Writing
the same value sends no reply. The store uses the supplied `onSuccess` ID.

Each component calls at most one local handler. An exact method wins, then
the longest matching `prefix.*`, then `"*"`. The suffix matches one or more
segments, so `products.*` matches `products.5.title` and excludes `products`
and `productsExtra.5`. The handler receives the full local message. Addressed
children still receive their part of the ID. A catch-all also handles
messages such as `navigate` that would otherwise use built-in defaults.

**Routing.** A component can also list children by path, and put one
`+outlet` in its template where the matching page goes. Routing nests; a routed
child sees only the path below its base, and `router.navigate` from it is
relative to that base:

```ts
routing: {
  "/": { component: roles, key: "roles", name: "roles" },
  "/tasks": { component: tasks, key: "tasks" },   // /admin/tasks, which routes again
  "*": { view: notFoundView },
},
// the shell: routeChanged: (msg, _s, { setRoute }) => setRoute(msg.payload)
// pages load data in `enter`, and clean up in `leave`
```

See [docs/routing.md](../docs/routing.md). The same components render on the
server, and the browser hydrates the markup: [docs/ssr.md](../docs/ssr.md).

**Children.** A parent lists its children once. One name ties everything
together: the `#users` of the embed in the template, the key in `children`,
and `state.users`.

```ts
class Dashboard extends Component<DashboardState> {
  view = view;
  children: Children<DashboardState> = {
    // the annotation types the arrows below
    users: {
      component: usersList, // or select: (s) => s.usersComponent
      key: "users", // the child sees state.users
      props: (s) => ({ filter: s.filter }), // plus read-only inputs from the parent
    },
  };
  mounted(_msg: Message, _s: DashboardState, { send }: ComponentCtx) {
    return send("users", "load"); // the parent starts the child
  }
  "users.remove"(msg: Message) {
    return [/* the parent may observe its children */];
  }
}
export const dashboard = new Dashboard();
```

```pavlus
// dashboard.pavlus
div.dashboard
  input.filter(value=filter @input=filterInput)
  +{usersComponent}#users(...users filter=filter)
```

- `users.*` messages reach the child as `*`; its store paths and reply ids get
  the prefix back. The child never sees the parent.
- Events in the child template are sent as `users.<message>` automatically.
- `+{usersComponent}` is a value in the state: when it changes (list to
  table), the old DOM is replaced; when it stays, only the child's `diff`
  runs. The child's state lives under `users` and survives the swap.
- `createApp({ app: dashboard, mount: "#app" })` renders it; `mounted` is the first message.

**Keyed children.** An embed inside a loop can carry a key — `+Row#row(key=user.id)` —
and the boundary turns per element (`each`): the child sees only
`state.byId[7]`, its store paths root at `byId.7.…`, its replies come back as
`row.7.saved`, and messages of keys with no element are dropped. One name,
one address per row — details in [docs/child-views.md](../docs/child-views.md),
section 11.

Wrappers (`compose`, `mapMessage`, `mapEffects`, `namespace`, `withLogging`)
work on functions and components alike (they return functions). Purity of app code is the author's responsibility: the
framework does not police it. Design notes: [docs/child-views.md](../docs/child-views.md).

## Editor support

The [editor tools](../editors) include a tree-sitter grammar and a Zed
extension. Run `./framework/editors/zed/dev-extension.sh` from the workspace
root to install it.

## Development

From the workspace root, run

```sh
npm install
npm test -w @pavlus/client
npm run typecheck -w @pavlus/client
npm run build -w @pavlus/client
```

The [workspace Biome configuration](../../biome.json) formats TypeScript
with two spaces and an 80-column line width.

The source is **erasable-syntax only** (`erasableSyntaxOnly` in
`tsconfig.json`): no enums, namespaces or constructor parameter properties, so
Node can run it with its built-in type stripping, which is how the app's
`vite.config.ts` loads the plugin.

Publish with `npx jsr publish`.
