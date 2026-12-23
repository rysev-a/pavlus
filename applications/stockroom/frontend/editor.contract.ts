import type { draft, Editor } from "./editor.ts";
import type { Inventory } from "./app.ts";

export type State = ReturnType<typeof draft>;
// The parent handles dismissal and keyboard shortcuts before child routing.
export type Handlers = Editor & {
  close: Inventory["editor.close"];
  key: Inventory["editor.key"];
};
