# http

A request belongs to the child that returned the effect. Two instances such as
`card.7` and `card.8` can both use `id: "save"`. Calling `http.cancel("save")`
from card 7 leaves card 8 alone. When the child goes away, Pavlus aborts its
requests and drops delayed and queued work. A server may already have accepted
the write, so choose a suitable concurrency policy for saves.

| `concurrency` | Another request with the same ID in this scope |
|---|---|
| `"latest"` (default) | Abort earlier requests and discard pending work. |
| `"first"` | Ignore the new request while busy. |
| `"parallel"` | Run both and deliver each result with its own message context. |
| `"queue"` | Start the next request after the previous reply, including error replies. |

`debounce` delays the start of a request in milliseconds. Use it with
`"latest"` for search so each keystroke restarts the delay. Keep one policy
per ID. Enable `onDiagnostic` on the app to catch conflicting policies.

```ts
import {
  createHttpPlugin,
  httpEffector as http,
} from "@pavlus/client/plugins/http";

createApp({ app, plugins: { store, http: createHttpPlugin() } });
```

## Effectors

```ts
http.request({
  id: "users",
  url: "/api/users?q=ann",
  onSuccess: "loaded",
  onError: "failed",
})

http.request({
  id: "save",
  method: "POST",
  url: "/api/users",
  body: { name: "Ann" },            // objects are sent as JSON
  onSuccess: "saved",
  onError: "saveFailed",
})

http.cancel("users")
```

| Effect | Fields | Meaning |
|---|---|---|
| `request` | `id`, `url`, `onSuccess`, `onError`, `method?`, `headers?`, `body?`, `responseType?`, `concurrency?`, `debounce?` | Send a request. |
| `cancel` | `id` | Cancel all work under this local ID. |

- `method` defaults to `GET`. `headers` is a plain object.
- `body`: a string is sent as it is; anything else is `JSON.stringify`-ed and
  `content-type: application/json` is added unless you set one.
- `responseType`: `"json"` (default) or `"text"`. A body that is not valid JSON
  gives `data: null`.

## Messages sent back

| When | Message |
|---|---|
| 2xx response | `{ id: onSuccess, payload: { status, data } }` |
| other status | `{ id: onError, payload: { status, error: statusText, data } }` |
| network failure | `{ id: onError, payload: { error: message } }` |
| **cancelled or replaced** | **nothing** |

A cancelled request never produces a message, not even an error, and the
answer of a replaced request that still arrives is ignored. A request that
finished is forgotten, so its id can be reused.

```ts
// debounced search: only the answer to the last query matters
searchFire: (msg) => [http.request({ id: "search", debounce: 300, url: `/api/users?q=${msg.payload}`, onSuccess: "found", onError: "searchFailed" })],
```

## Plugin API and options

```ts
const plugin = createHttpPlugin({ fetch })   // default: globalThis.fetch
plugin.pending();                            // busy local IDs, one per scope and ID
await plugin.settled();                       // includes delays, queued jobs and follow-up requests
```

`dispose()` aborts everything in flight.

## In tests

```ts
const plugin = createHttpPlugin({
  fetch: (async () => ({ ok: true, status: 200, statusText: "OK", json: async () => [] })) as unknown as typeof fetch,
});
```

The fake only needs `ok`, `status`, `statusText` and `json()` / `text()`. To
test cancelling, return a promise that resolves later and check that no
message arrives.
