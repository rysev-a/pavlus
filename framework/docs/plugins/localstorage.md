# localstorage

Where a page keeps its data between visits. `save` writes a text under a key,
`load` reads it back. The store is `localStorage` when the browser has it, and
a map in RAM when it does not (a sandboxed frame, a test): the page works the
same, it just forgets when it closes.

```ts
import {
  createLocalStoragePlugin,
  localStorageEffector as storage,
} from "@pavlus/client/plugins";

createApp({
  app,
  plugins: { localstorage: createLocalStoragePlugin() },
  mount: "#app",
});
```

## Effects

```ts
storage.save("pavlus-flow-studio", projectText(model));
storage.load("pavlus-flow-studio", "loaded");
```

| Effect | Fields             | Meaning                                                                              |
| ------ | ------------------ | ------------------------------------------------------------------------------------ |
| `save` | `key`, `text`      | Write the text under the key. No reply (a full disk is ignored).                     |
| `load` | `key`, `onSuccess` | Read the key back: replies `{ text }` to `onSuccess` — `null` when nothing is saved. |

## A project answered by a server

The [Diagram Programming](https://github.com/pavlus) app wraps this plugin:
its workspace answers `save` / `load` for the keys of the two studios with the
project's documents in Postgres, and lets every other key through to the plain
store. The studios cannot tell the difference — the payload shape is the
contract.

## Options

```ts
createLocalStoragePlugin({ storage }); // default: localStorage, RAM when there is none
```

The store is looked at on every effect (not captured once), so a test may put
`localStorage` in place after the plugin was created.

## In tests

Pass a map-backed store, or stub `globalThis.localStorage`:

```ts
const mem = new Map<string, string>();
const storagePlugin = createLocalStoragePlugin({
  storage: {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
  },
});
```
