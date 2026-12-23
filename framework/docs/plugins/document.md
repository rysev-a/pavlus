# document

The things the document itself does for a page: the clipboard, opening a URL,
the keyboard shortcuts (the message events carry no modifiers), the media
queries, the full screen — and the prefix a page answers to when it is
embedded in an app.

```ts
import {
  createDocumentPlugin,
  documentEffector as doc,
} from "@pavlus/client/plugins";

createApp({
  app,
  plugins: { document: createDocumentPlugin() },
  mount: "#app",
});
```

## Effects

```ts
doc.copy(text, "copiedJson", "copyFailed");
doc.open("https://example.com");
doc.keys("key", { root: ".fs", keys: ["Delete", "Escape", " "] });
doc.unkeys();
doc.media("(prefers-reduced-motion: reduce)", "gotMotion");
doc.fullscreen(".fs", "fullChanged");
doc.prefix("gotPrefix");
```

| Effect       | Fields                           | Meaning                                                                                                                                                                                                                                                                                                             |
| ------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `copy`       | `text`, `onSuccess?`, `onError?` | Write the text to the clipboard; replies to `onSuccess` or `onError` (no reply ids given: silently).                                                                                                                                                                                                                |
| `open`       | `url`                            | Open an `http(s)` URL in a new tab (`noopener`). Other schemes are ignored.                                                                                                                                                                                                                                         |
| `keys`       | `onMessage`, `root?`, `keys?`    | Send `{ key, ctrl, shift }` for the keys outside text fields to `onMessage`. Only while an element matching `root` (default `.vb`) is on the page. `keys` lists the wanted keys (default: Delete, the arrows, Escape, and Ctrl+Z / Y / D, which always come). Space and Enter are left to a focused button or link. |
| `unkeys`     | —                                | Stop listening for the shortcuts.                                                                                                                                                                                                                                                                                   |
| `media`      | `query`, `onSuccess`             | Reply `{ matches }` for a media query, once (a theme reads it when it opens).                                                                                                                                                                                                                                       |
| `fullscreen` | `selector`, `onSuccess`          | Toggle the full screen for the element that matches `selector` (the page itself where the browser has no such thing). Replies `{ on }` each time it changes.                                                                                                                                                        |
| `prefix`     | `name`, `onSuccess`              | Reply the prefix that messages of the asking component carry (`name` is the reply id without it). See below.                                                                                                                                                                                                        |

## The prefix of an embedded page

A page embedded in an app lives under a name: the app addresses it through the
names it sits behind (`route.vb.gotPrefix` for the page `vb` at
`route.vb`). The effect ids a child returns get that prefix on the way out —
which is how the plugin sees it: it takes the reply address apart with `takeMessage` (a pure
function in `src/plugins/document/take.ts`) and
answers with the prefix (`"route.vb."`). The page needs it to speak back: a
drawing it mounted (an svg plot) dispatches raw message ids, and the page
bakes the prefix into them so the app routes them back to the right child.

## Options

```ts
createDocumentPlugin({ document }); // default: the global document
```

## In tests

Pass a fake document that collects the listeners:

```ts
const listeners: ((e: Event) => void)[] = [];
const fakeDoc = {
  addEventListener: (_: string, f: (e: Event) => void) => listeners.push(f),
  removeEventListener: () => listeners.pop(),
  querySelector: () => ({}),
} as unknown as Document;
const documentPlugin = createDocumentPlugin({ document: fakeDoc });
```
