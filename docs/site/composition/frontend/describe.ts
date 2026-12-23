import type { Effect, Patch } from "@pavlus/client";
import type { Pass, Step } from "../app/trace.ts";

export function summary(effect: Effect) {
  if (effect.plugin === "store") return String(effect.path);
  if (effect.plugin === "http") return String(effect.url);
  const patch = (effect.patches as Patch[])[0];
  return patch && "id" in patch ? patch.op + " → " + patch.id : "No patch";
}

export function describe(pass: Pass, step: Step, key: string) {
  const { direction, index } = step;
  const leaf = pass.calls.at(-1)!;
  const id = leaf.message.id;
  const missing = leaf.level !== "Card";
  if (direction === "perform") {
    const e = pass.effects[index];
    if (e.plugin === "http")
      return [
        "HTTP starts the request",
        "The HTTP plugin sends a POST through the demo transport. The request ID keeps this card’s request separate from its sibling’s.",
      ];
    if (e.plugin === "store")
      return [
        "Store writes a new state",
        "The store changes " +
          e.path +
          " and queues " +
          e.onSuccess +
          ". Its payload contains the old and new root states.",
      ];
    return [
      "DOM updates one node",
      "The DOM plugin resolves the scoped ID and applies the text patch. The sibling keeps its existing node and state.",
    ];
  }
  if (direction === "capture") {
    if (index === 0) {
      if (missing)
        return [
          "A reply arrives late",
          "Card " +
            key +
            " has already been removed. Follow its old address to see where delivery stops.",
        ];
      if (id === "paint")
        return [
          "A store write starts a new message",
          "The store has already changed. The paint message carries both snapshots so the child can calculate the difference.",
        ];
      if (id === "failed" || id === "saved")
        return [
          "HTTP sends the reply",
          "The plugin uses " +
            (id === "saved" ? "onSuccess" : "onError") +
            " as the address. It re-enters the same route as the click.",
        ];
      return [
        "A click enters the app",
        "The compiled button supplies the full address. App receives the entire state and routes the message to Board.",
      ];
    }
    if (index === 1)
      return [
        "Board gets its slice",
        "The board boundary removes the “board.” prefix and selects state.board. The app’s theme stays outside.",
      ];
    return [
      "Card " + key + " receives " + id,
      id === "paint"
        ? "Both previous and next are now local card states. The view can run its own diff without knowing the parent layout."
        : "The keyed boundary removes the “card." +
          key +
          ".” prefix and reads items[" +
          key +
          "]. The child gets only its own title, status and local message.",
    ];
  }
  if (missing)
    return index === 1
      ? [
          "The key is gone",
          "The items map has no entry for " +
            key +
            ". The boundary returns an empty array without calling a child.",
        ]
      : [
          "No effects reach the plugins",
          "The late reply leaves the other card untouched. No store write or DOM update is needed.",
        ];
  if (index === 2) {
    if (id === "paint")
      return [
        "The child computes a patch",
        "The card calls its compiled diff and returns a DOM update with a local node ID. It leaves the mount target open.",
      ];
    if (id === "save")
      return [
        "The child returns two effects",
        "Save asks HTTP to post the title and the store to show Saving. All paths and reply names are local.",
      ];
    return [
      "The child requests a write",
      "The card returns store.set with a local path. It requests a paint message when the value changes.",
    ];
  }
  const parent = index === 0 ? "App" : "Board";
  if (id === "paint")
    return [
      parent + " scopes the DOM patch",
      index === 1
        ? "Board fills the loop slot with key " +
          key +
          " and adds the embed’s ID. The same key follows the card when its position changes."
        : "App adds the board embed’s ID. The final patch addresses the node created by the original render.",
    ];
  if (id === "save")
    return [
      parent + " enriches both effects",
      index === 1
        ? "The boundary prefixes replies with “card." +
          key +
          ".” and store paths with “items." +
          key +
          ".” Board’s mapEffects adds the card URL and request ID."
        : "App adds its own address to the replies and the write. Its HTTP policy prepends /api/board before the plugins run.",
    ];
  return [
    parent + " scopes the write",
    "The store path becomes " +
      pass.calls[index].effects[0].path +
      ". The reply address becomes " +
      pass.calls[index].effects[0].onSuccess +
      ".",
  ];
}
