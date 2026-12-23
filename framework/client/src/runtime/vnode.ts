/** Message descriptor attached to a DOM event in the template. */
export interface EventMsg {
  id: string;
  payload?: unknown;
  prevent?: boolean;
  stop?: boolean;
}

export interface ElementVNode {
  t: "el";
  /** Present only when the element is later patched. */
  id?: string;
  /** The compiler proved that one loop owns all children. */
  listPrefix?: string;
  tag: string;
  attrs: Record<string, string>;
  events: Record<string, EventMsg>;
  children: VNode[];
}

export interface TextVNode {
  t: "text";
  id?: string;
  text: string;
}

/** Empty comment node that delimits an `if` / `for` block. */
export interface MarkerVNode {
  t: "marker";
  id: string;
}

export type VNode = ElementVNode | TextVNode | MarkerVNode;

/** Append to a known parent or insert before a sibling. */
type Placement = { parent: string } | { before: string };

/**
 * DOM changes produced by `diff`. Patches are plain data: the DOM plugin is
 * the only code that applies them.
 */
/** Child indices from the first mounted node. Row operations use the
 * previous order, then binding patches address the resulting order. */
export interface Position {
  at?: number[];
  end?: number[];
  rows?: {
    /** Resolve fresh endpoints even when separate diffs are concatenated. */
    first: boolean;
    start: number;
    width: number;
    last?: boolean;
    span?: number;
    source?: number;
    before?: number;
  };
}
export type Patch = Position &
  (
    | { op: "text"; id: string; text: string }
    | { op: "attr"; id: string; name: string; value: string }
    | { op: "rmAttr"; id: string; name: string }
    | { op: "handler"; id: string; event: string; msg: EventMsg }
    | ({ op: "insert"; nodes: VNode[] } & Placement)
    /** The loop owns every child of this element. */
    | { op: "clearChildren"; id: string }
    /** Remove everything strictly between markers `from` and `to`. */
    | { op: "clear"; from: string; to: string }
    /** Remove the sibling range `from`..`to`, both included. */
    | { op: "remove"; from: string; to: string }
    /** Move the inclusive sibling range to its new position. */
    | ({ op: "move"; from: string; to: string } & Placement)
  );

/** A complete list of immutable writes relative to the view state is required.
 * Omit hints when the changed paths are unknown. */
export type ViewChange = { readonly path: import("@pavlus/paths").Path } & (
  | { readonly type: "set" | "remove" }
  | { readonly type: "merge" | "update"; readonly keys?: readonly string[] }
  | { readonly type: "insert"; readonly index: number }
  | { readonly type: "move"; readonly from: number; readonly to: number }
);

/**
 * A compiled template. Both functions are pure.
 *
 * `sfx` (node id suffix) and `ns` (message id prefix) are passed by a parent
 * view that embeds this one; a top-level view uses the defaults. `env` is the
 * component that owns the view, which `+outlet` needs for its `routing`.
 */
export interface View<S = any> {
  render(state: S, sfx?: string, ns?: string, env?: unknown): VNode[];
  diff(
    prev: S,
    next: S,
    changesOrSuffix?: string | readonly ViewChange[],
    ns?: string,
    env?: unknown,
  ): Patch[];
  /** Where the embedded children live: name → the id scope it renders under. */
  meta?: {
    positional?: boolean;
    passive?: boolean;
    embeds: Record<string, string>;
    /** The node id of `+outlet`, or false when there is none. */
    outlet: number | false;
  };
}

/** The comments the DOM plugin (and `renderToString`) put around a render. */
export const RENDER_START = "pavlus";
export const RENDER_END = "/pavlus";

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Keep dynamic keys inside comments even if a key contains "-->".
const anchor = (id: string) => encodeURIComponent(id).replaceAll("-", "%2D");

/** Serializes vnodes to HTML. Block markers are dropped unless asked for. */
export function toHtml(
  nodes: VNode[],
  opts: { markers?: boolean; live?: boolean } = {},
): string {
  let out = "";
  for (const n of nodes) {
    if (n.t === "text") {
      out +=
        opts.live && n.id != null
          ? `<!--p:${anchor(n.id)}-->${esc(n.text)}<!--/-->`
          : esc(n.text);
    } else if (n.t === "marker") {
      if (opts.live) out += `<!--p:${anchor(n.id)}-->`;
      else if (opts.markers) out += `<!--${n.id}-->`;
    } else {
      out += `<${n.tag}`;
      let attrs = n.attrs;
      if (opts.live) {
        attrs = { ...attrs };
        if (n.tag === "form" && n.events.submit) attrs.method ??= "post";
        if (n.id != null) attrs["data-pv"] = n.id;
        for (const [event, msg] of Object.entries(n.events)) {
          attrs["data-pv-" + event] = JSON.stringify([msg.id, msg.payload]);
        }
      }
      for (const [k, v] of Object.entries(attrs)) {
        out += ` ${k}="${esc(v).replace(/"/g, "&quot;")}"`;
      }
      out += ">";
      if (!VOID.has(n.tag)) {
        out += toHtml(n.children, opts) + `</${n.tag}>`;
      }
    }
  }
  return out;
}
