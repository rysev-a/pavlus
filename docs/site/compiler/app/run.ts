/**
 * Runs the generated `diff` line by line. The text of the module is the
 * compiler's; each statement gets a call in front of it that records the line,
 * the value of a `const`, the answer of an `if`, the patch of a `push`.
 */
import * as runtime from "../../../../framework/client/src/runtime/helpers.ts";
import type {
  Patch,
  View,
  VNode,
} from "../../../../framework/client/src/runtime/vnode.ts";
import type { CodeLine } from "./emit.ts";

/** One thing that happened while `diff` ran. `i` is the code line. */
export type Hit =
  | { k: "enter"; unit: number; prev: unknown; next: unknown }
  | { k: "leave"; unit: number }
  | { k: "line"; unit: number; i: number }
  | { k: "value"; unit: number; i: number; name: string; value: unknown }
  | { k: "test"; unit: number; i: number; ok: boolean }
  | { k: "patch"; unit: number; i: number; patch: Patch }
  | { k: "list"; unit: number; i: number; prev: string[]; next: string[] }
  | {
      k: "op";
      unit: number;
      i: number;
      op: "remove" | "insert" | "move" | "common";
      key: string;
      before: string | null;
      /** The surviving items in DOM order after the operation. */
      order: string[];
    };

export interface RunnableUnit {
  name: string;
  code: CodeLine[];
  /** Local name in the template → index of the child unit. */
  children: Record<string, number>;
}

export interface Runnable {
  /** `scope` is what a parent passes: the id and message prefixes. */
  render(state: unknown, ...scope: [string?, string?]): VNode[];
  diff(prev: unknown, next: unknown): { patches: Patch[]; hits: Hit[] };
}

/** Index after the `)` that closes the `(` at `open`, skipping strings. */
function closing(text: string, open: number): number {
  let depth = 0;
  let quote = "";
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"') quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return -1;
}

/** The line with its recording calls. */
export function instrument(
  text: string,
  i: number,
  fn: CodeLine["fn"],
): string {
  if (fn !== "diff") return text;
  const s = text.trim();
  if (!s || s.startsWith("//") || s.startsWith("/**")) return text;
  if (s.startsWith("function diff(")) return `${text} __rec.enter(prev, next);`;
  if (s === "const patches = [];") return `const patches = __rec.patches();`;
  if (s === "return patches;") return `return __rec.leave(patches);`;
  if (s === "if (prev === next) return patches;")
    return `if (__rec.test(${i}, prev === next)) return __rec.leave(patches);`;
  const branch = /^(\} else )?if \(/.exec(s);
  if (branch) {
    const open = branch[0].length - 1;
    const end = closing(s, open);
    return `${s.slice(0, open)}(__rec.test(${i}, ${s.slice(open + 1, end - 1)}))${s.slice(end)}`;
  }
  if (s === "} else {") return `${s} __rec.line(${i});`;
  const value = /^const ([\w$]+) = (.*);$/.exec(s);
  if (value)
    return `const ${value[1]} = __rec.value(${i}, ${JSON.stringify(value[1])}, (${value[2]}));`;
  const method = /^(?:remove|move|insert|common)\([^)]*\) \{/.exec(s);
  if (method)
    return `${method[0]} __rec.line(${i});${s.slice(method[0].length)}`;
  if (
    /^(?:const |patches\.push\(|diffKeyedList\(|for \(|setAttr\(|[\w$]+\.push\()/.test(
      s,
    )
  )
    return `__rec.line(${i}); ${s}`;
  return text;
}

/**
 * `new Function`, or the same through a script element where the page's
 * security policy allows inline scripts but not `eval`.
 */
export function evaluate(names: string[], body: string): Function {
  try {
    return new Function(...names, body);
  } catch (e) {
    if (e instanceof SyntaxError || typeof document === "undefined") throw e;
    const slot = "__pavlusUnit";
    const script = document.createElement("script");
    script.textContent = `window.${slot} = function (${names.join(", ")}) {\n${body}\n}`;
    document.head.append(script);
    script.remove();
    const made = (window as unknown as Record<string, Function>)[slot];
    if (!made) throw e;
    return made;
  }
}

const copy = <T>(v: T): T =>
  v === undefined || typeof v === "function" ? v : structuredClone(v);

/** Instantiates the units, the last one being the root of the page. */
export function runnable(units: RunnableUnit[]): Runnable {
  const hits: Hit[] = [];
  let recording = false;
  const seen = new Set<Patch>();
  const add = (h: Hit): void => {
    if (recording) hits.push(h);
  };

  const recorder = (unit: number) => {
    let at = 0;
    const back: number[] = [];
    return {
      enter(prev: unknown, next: unknown) {
        back.push(at);
        add({ k: "enter", unit, prev, next });
      },
      leave(patches: Patch[]) {
        at = back.pop() ?? 0;
        add({ k: "leave", unit });
        return [...patches];
      },
      line(i: number) {
        at = i;
        add({ k: "line", unit, i });
      },
      value<T>(i: number, name: string, value: T): T {
        at = i;
        add({ k: "value", unit, i, name, value: plain(value) });
        return value;
      },
      test<T>(i: number, answer: T): T {
        at = i;
        add({ k: "test", unit, i, ok: Boolean(answer) });
        return answer;
      },
      patches(): Patch[] {
        const list: Patch[] = [];
        list.push = (...items: Patch[]) => {
          for (const patch of items) {
            // what a child's diff returned was recorded where it was made
            if (!seen.has(patch)) add({ k: "patch", unit, i: at, patch });
            seen.add(patch);
            Array.prototype.push.call(list, patch);
          }
          return list.length;
        };
        return list;
      },
      list: (
        prev: string[],
        next: string[],
        startId: (key: string) => string,
        endId: string,
        ops: runtime.KeyedListOps,
        line?: number,
      ): void => {
        const call = at;
        add({ k: "list", unit, i: call, prev: [...prev], next: [...next] });
        // the order of the items in the DOM, kept next to the real algorithm
        let order = prev.filter((k) => next.includes(k));
        const keyOf = (before: string): string | null =>
          next.find((k) => startId(k) === before) ?? null;
        const place = (key: string, before: string | null): void => {
          order = order.filter((k) => k !== key);
          const slot = before === null ? order.length : order.indexOf(before);
          order.splice(slot, 0, key);
        };
        let gone = prev.filter((k) => !next.includes(k));
        const log = (
          op: "remove" | "insert" | "move" | "common",
          key: string,
          before: string | null,
        ): void => {
          add({
            k: "op",
            unit,
            i: call,
            op,
            key,
            before,
            order:
              gone.length === 0
                ? [...order]
                : prev.filter((k) => order.includes(k) || gone.includes(k)),
          });
        };
        runtime.diffKeyedList(
          prev,
          next,
          startId,
          endId,
          {
            remove(key,source) {
              gone = gone.filter((k) => k !== key);
              log("remove", key, null);
              ops.remove(key,source);
            },
            insert(index, before,anchor) {
              place(next[index], keyOf(before));
              log("insert", next[index], keyOf(before));
              ops.insert(index, before,anchor);
            },
            move(key, before,source,anchor) {
              place(key, keyOf(before));
              log("move", key, keyOf(before));
              ops.move(key, before,source,anchor);
            },
            common(prevIndex, nextIndex) {
              log("common", next[nextIndex], null);
              ops.common(prevIndex, nextIndex);
            },
          },
          line,
        );
      },
    };
  };

  const views: View[] = [];
  units.forEach((unit, index) => {
    const rec = recorder(index);
    const helpers: Record<string, unknown> = {
      ...runtime,
      diffKeyedList: rec.list,
      __rec: rec,
    };
    for (const [local, child] of Object.entries(unit.children))
      helpers[local] = views[child];
    const names = Object.keys(helpers);
    const body = unit.code.map((l) => instrument(l.text, l.i, l.fn)).join("\n");
    views.push(
      evaluate(
        names,
        `${body}\nreturn { render, diff, meta };`,
      )(...names.map((n) => helpers[n])) as View,
    );
  });
  const root = views[views.length - 1];

  return {
    render: (state, ...scope) => root.render(state, ...scope),
    diff(prev, next) {
      hits.length = 0;
      seen.clear();
      recording = true;
      try {
        return { patches: root.diff(prev, next), hits: copy(hits) };
      } finally {
        recording = false;
      }
    },
  };
}

/** Functions (`userStartId`) have no value worth showing. */
function plain(v: unknown): unknown {
  return typeof v === "function" ? undefined : v;
}
