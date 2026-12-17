/**
 * The pages behind the live slides: a compiled template on a real page, and a
 * look at what its updates need. By id it is painted by the DOM plugin of
 * pavlus, and we look into the memory of the plugin. By place it is the
 * experiment in `app/position.ts`, which has no memory.
 */
import { DomPlugin } from "../../../../framework/client/src/plugins/dom/mod.ts";
import type { View } from "../../../../framework/client/src/runtime/vnode.ts";
import { literal } from "../app/deck.ts";
import type { Exhibit, Snapshot, State, Thing } from "../app/memory.ts";
import type { PlaceView } from "../app/position.ts";
import { apply, build } from "./place.ts";

/** What a slide can do with its page. */
export interface Backstage {
  /** The real pages; they move from scene to scene. */
  roots: HTMLElement[];
  set(change: State): void;
  /** A button that is no field: `mount`, `stranger`. */
  act(name: string): void;
  snapshots(): Snapshot[];
}

/** What the plugin keeps to itself: the notebook of each mount. */
interface Inside {
  instances: Map<Element, { nodes: Map<string, Node> }>;
}

// Read the actual per-mount index for both the slides and the comparison.
export function mountedNodes(dom: DomPlugin, root: Element): ReadonlyMap<string, Node> {
  const inside = dom as unknown as Inside;
  return inside.instances.get(root)?.nodes ?? new Map();
}

const STRANGER = "data-stranger";

/** The things in `<p>`, read from the page. */
function read(
  root: HTMLElement,
  more: (n: Node) => Partial<Thing>,
): Pick<Snapshot, "things" | "html" | "stranger"> {
  const p = root.querySelector("p");
  return {
    things: [...(p?.childNodes ?? [])].map(
      (n): Thing => ({
        kind: n.nodeType === 8 ? "flag" : n.nodeType === 1 ? "el" : "text",
        text: n.nodeType === 8 ? "" : (n.textContent ?? ""),
        ...(n.nodeType === 1 && { tag: n.nodeName.toLowerCase() }),
        ...((n as Element).hasAttribute?.(STRANGER) && { stranger: true }),
        ...more(n),
      }),
    ),
    // without the two comments around the whole mount
    html: root.innerHTML.replace(/<!--\/?pavlus-->/g, ""),
    stranger: root.querySelector(`[${STRANGER}]`) !== null,
  };
}

/** Puts a thing into the page that no template knows, or takes it away. */
function stranger(root: HTMLElement): void {
  const there = root.querySelector(`[${STRANGER}]`);
  if (there) {
    there.remove();
    return;
  }
  const el = document.createElement("b");
  el.setAttribute(STRANGER, "");
  el.textContent = "hi!";
  root.querySelector("p")?.prepend(el);
}

class IdPage implements Backstage {
  readonly root = document.createElement("div");
  readonly roots = [this.root];
  private readonly view: View;
  private readonly dom = new DomPlugin();
  private state: State;
  private patches = "[]";
  private fresh: string[] = [];
  private mounted = false;

  constructor(view: View, first: State) {
    this.view = view;
    this.state = first;
    this.act("mount");
  }

  private ctx() {
    return {
      dispatch() {},
      getState: () => this.state as never,
      dispatchEffect() {},
    };
  }

  private notebook(): ReadonlyMap<string, Node> {
    return mountedNodes(this.dom, this.root);
  }

  act(name: string): void {
    this.patches = "[]";
    this.fresh = [];
    if (name === "stranger") return stranger(this.root);
    // takes the page away, or builds it again from the state
    if (this.mounted) this.dom.unmount(this.root);
    else {
      this.dom.init(this.ctx());
      this.dom.mount(this.root, this.view, { ctx: this.ctx() });
    }
    this.mounted = !this.mounted;
    this.fresh = [...this.notebook().keys()];
  }

  set(change: State): void {
    const prev = this.state;
    this.state = { ...prev, ...change };
    this.fresh = [];
    if (!this.mounted) return;
    const before = new Set(this.notebook().keys());
    const patches = this.view.diff(prev, this.state);
    this.dom.update(this.root, patches);
    this.patches = literal(patches);
    this.fresh = [...this.notebook().keys()].filter((id) => !before.has(id));
  }

  snapshots(): Snapshot[] {
    const ids = new Map([...this.notebook()].map(([id, node]) => [node, id]));
    return [
      {
        state: this.state,
        mounted: this.mounted,
        patches: this.patches,
        fresh: this.fresh,
        ...read(this.root, (n) => (ids.has(n) ? { id: ids.get(n)! } : {})),
      },
    ];
  }
}

class PlacePage implements Backstage {
  readonly root = document.createElement("div");
  readonly roots = [this.root];
  private readonly view: PlaceView;
  private state: State;
  private patches = "[]";
  private fresh: string[] = [];
  /** Only for the picture: so that a text keeps its box when it moves. */
  private readonly keys = new WeakMap<Node, string>();
  private made = 0;

  constructor(view: PlaceView, first: State) {
    this.view = view;
    this.state = first;
    this.root.append(...view.render(first).map(build));
  }

  act(name: string): void {
    this.patches = "[]";
    this.fresh = [];
    if (name === "stranger") stranger(this.root);
  }

  set(change: State): void {
    const prev = this.state;
    this.state = { ...prev, ...change };
    const known = new Set(this.root.querySelector("p")?.childNodes);
    const orders = this.view.diff(prev, this.state);
    apply(this.root, orders);
    this.patches = literal(orders);
    this.fresh = [...(this.root.querySelector("p")?.childNodes ?? [])]
      .filter((n) => !known.has(n))
      .map((n) => this.key(n));
  }

  private key(n: Node): string {
    let key = this.keys.get(n);
    if (key === undefined) {
      key = `n${this.made++}`;
      this.keys.set(n, key);
    }
    return key;
  }

  snapshots(): Snapshot[] {
    return [
      {
        state: this.state,
        mounted: true,
        patches: this.patches,
        fresh: this.fresh,
        ...read(this.root, (n) =>
          n.nodeType === 3 ? { key: this.key(n) } : {},
        ),
      },
    ];
  }
}

/** The same template twice, and everything happens to both. */
class Duel implements Backstage {
  readonly roots: HTMLElement[];
  private readonly pages: Backstage[];

  constructor(pages: Backstage[]) {
    this.pages = pages;
    this.roots = pages.flatMap((p) => p.roots);
  }
  set(change: State): void {
    for (const p of this.pages) p.set(change);
  }
  act(name: string): void {
    for (const p of this.pages) p.act(name);
  }
  snapshots(): Snapshot[] {
    return this.pages.flatMap((p) => p.snapshots());
  }
}

export function open({ page, first }: Exhibit): Backstage {
  if (page.kind === "id") return new IdPage(page.view, first);
  if (page.kind === "place") return new PlacePage(page.view, first);
  return new Duel([
    new IdPage(page.id, first),
    new PlacePage(page.place, first),
  ]);
}
