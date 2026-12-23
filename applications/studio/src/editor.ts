import type { Effect, Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { nodeIcons } from "./icons.ts";
import {
  blank,
  check,
  createStep,
  acceptsActions,
  kinds,
  readFlow,
  required,
  type Flow,
  type Step,
  type Kind,
} from "./graph.ts";
import {
  fit,
  zoom,
  translate,
  type Movement,
  type Marquee,
  type Camera,
  type Box,
  type Link,
} from "./layout.ts";
import sample from "./auth.scenario.json" with { type: "json" };

export const example = () => readFlow(structuredClone(sample));
export type Editor = {
  flow: Flow;
  past: Flow[];
  future: Flow[];
  selection: string[];
  camera: Camera;
  box: Box;
  menu: string;
  hand: boolean;
  link: Link | null;
  source: string;
  drag?: Movement;
  marquee?: Marquee;
  notice: string;
};
const first = (f: Flow) =>
  f.nodes.find((n) => n.kind === "login") ?? f.nodes[0];
export function initial(flow: Flow): Editor {
  const box = { width: 1024, height: 740 };
  return {
    flow,
    selection: [first(flow).id],
    past: [],
    future: [],
    camera: fit(flow, box),
    box,
    menu: "",
    hand: false,
    link: null,
    source: "",
    notice: "",
  };
}
export const io = (type: string, data?: unknown): Effect => ({
  plugin: "studio",
  type,
  data,
});
const write = (patch: Partial<Editor>) =>
  store.merge(patch, { onSuccess: "paint" });
export function edit(msg: Message, s: Editor): Effect[] {
  const { flow, past, future, box, camera, selection } = s;
  const selected = selection[0];
  const node =
    selection.length === 1
      ? flow.nodes.find((n) => n.id === selected)
      : undefined;
  const p = msg.payload as string;
  const value = msg.event?.value ?? "";
  const update = (patch: Partial<Editor>, ...effects: Effect[]) => [
    write(patch),
    ...effects,
  ];
  const note = (text: string) =>
    update({ notice: text, menu: "" }, io("clearNotice"));
  function select(ids: string[]) {
    return update({
      selection: ids,
      drag: undefined,
      marquee: undefined,
      menu: "",
      source: "",
      link: null,
    });
  }
  function change(
    next: Flow,
    patch: Partial<Editor> = {},
    history: Flow[] = [...past, flow].slice(-60),
    redo: Flow[] = [],
  ) {
    return update(
      {
        flow: next,
        drag: undefined,
        marquee: undefined,
        past: history,
        future: redo,
        menu: "",
        link: null,
        selection: selection.filter((id) =>
          next.nodes.some((n) => n.id === id),
        ),
        ...patch,
      },
      io("persist", next),
    );
  }
  function replace(
    id: string,
    patch: Partial<Step>,
    more: Partial<Editor> = {},
  ) {
    return change(
      {
        ...flow,
        nodes: flow.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      },
      more,
    );
  }
  function wire(link: Link, to: string, menu = "") {
    const from = flow.nodes.find((n) => n.id === link.from);
    if (!from || (to && flow.nodes.find((n) => n.id === to)?.kind === "start"))
      return note("Choose a destination other than Start.");
    return replace(
      from.id,
      {
        actions: from.actions.map((a) =>
          a.id === link.action ? { ...a, to } : a,
        ),
      },
      { selection: [from.id], menu },
    );
  }
  switch (msg.id) {
    case "resize": {
      const box = msg.payload as Box;
      return update({ box, camera: fit(flow, box) });
    }
    case "fit":
      return update({ camera: fit(flow, box) });
    case "camera":
      return update({ camera: msg.payload as Camera });
    case "zoom":
      return update({
        camera: zoom(
          camera,
          { x: box.width / 2, y: box.height / 2 },
          Number(p),
        ),
      });
    case "tool":
      return update({ hand: p === "hand", link: null, menu: "" });
    case "dismiss":
      if (!s.menu && !s.link && !s.notice && !s.source) return select([]);
      return update({ menu: "", link: null, notice: "" });
    case "notify":
      return note(p);
    case "clearNotice":
      return update({ notice: "" });
    case "menu": {
      const menu = s.menu === p ? "" : p;
      return update(
        { menu, link: null },
        ...(menu === "name" || menu === "path" ? [io("focusField")] : []),
      );
    }
    case "icon":
      if (!node || !Object.hasOwn(nodeIcons, p)) return [];
      return (node.icon ?? kinds[node.kind].icon) === p
        ? update({ menu: "" })
        : replace(selected, { icon: p });
    case "diagram":
      return update({ source: "", menu: "" });
    case "code":
      return update({ source: p || "ts", menu: "" });
    case "export":
      if (p !== "json" && check(flow).length)
        return update({ source: "", menu: "issues" });
      return [write({ menu: "" }), io("export", p)];
    case "copy":
      return [io("copy")];
    case "open":
    case "reset":
    case "new":
    case "rename":
      return [write({ menu: "" }), io(msg.id)];
    case "renamed":
      return p?.trim() ? change({ ...flow, name: p.trim().slice(0, 80) }) : [];
    case "resetConfirmed":
    case "newConfirmed":
    case "imported": {
      const next =
        msg.id === "newConfirmed"
          ? blank()
          : msg.id === "resetConfirmed"
            ? example()
            : (msg.payload as Flow);
      return change(next, {
        selection: [first(next).id],
        source: "",
        camera: fit(next, box),
        hand: false,
      });
    }
    case "undo":
      return past.length
        ? change(past.at(-1)!, {}, past.slice(0, -1), [flow, ...future])
        : [];
    case "redo":
      return future.length
        ? change(future[0], {}, [...past, flow], future.slice(1))
        : [];
    case "select":
      if (s.link) return wire(s.link, p);
      return select([p]);
    case "toggle":
      return select(
        selection.includes(p)
          ? selection.filter((id) => id !== p)
          : [...selection, p],
      );
    case "selectAll":
      return select(flow.nodes.map((n) => n.id));
    case "marquee":
      return update({ marquee: msg.payload as Marquee });
    case "clearSelection":
      return select([]);
    case "selectGroup":
      return select(msg.payload as string[]);
    case "cancelGesture":
      return update({ drag: undefined, marquee: undefined });
    case "connect":
      if (!node) return [];
      return update({
        link: { from: selected, action: p },
        hand: false,
        source: "",
        menu: "",
      });
    case "drop": {
      const { from, action, to } = msg.payload as Link & { to: string };
      return wire({ from, action }, to);
    }
    case "edge": {
      const { from, action } = msg.payload as Link;
      return update(
        {
          selection: [from],
          link: null,
          menu: "label:" + action,
          hand: false,
        },
        io("focusField"),
      );
    }
    case "target":
      if (!node) return [];
      return wire({ from: selected, action: p }, value, "actions");
    case "actionName":
      if (!node) return [];
      if (node.actions.find((a) => a.id === p)?.label === value.trim())
        return [];
      return replace(
        selected,
        {
          actions: node.actions.map((a) =>
            a.id === p ? { ...a, label: value.trim() } : a,
          ),
        },
        { menu: s.menu === "actions" ? "actions" : "" },
      );
    case "name":
    case "path":
      if (!node || (msg.id === "path" && !acceptsActions(node.kind))) return [];
      return value.trim() === node[msg.id]
        ? update({ menu: "" })
        : replace(selected, { [msg.id]: value.trim() });
    case "removeAction":
      return !node || required(node.kind, p)
        ? []
        : replace(
            selected,
            {
              actions: node.actions.filter((a) => a.id !== p),
            },
            { menu: "actions" },
          );
    case "addAction": {
      if (!node || !acceptsActions(node.kind) || node.actions.length >= 32)
        return [];
      let i = 1;
      while (node.actions.some((a) => a.id === "action" + i)) i++;
      return [
        ...replace(
          selected,
          {
            actions: [
              ...node.actions,
              {
                id: "action" + i,
                label: node.kind === "custom" ? "message" + i : "New action",
                to: "",
              },
            ],
          },
          { menu: "actions" },
        ),
        io("focusAction"),
      ];
    }
    case "add": {
      if (flow.nodes.length >= 200)
        return note("A scenario can have up to 200 steps.");
      const kind = p as Kind;
      let i = 1;
      while (flow.nodes.some((n) => n.id === kind + i)) i++;
      const x = Math.round((box.width / 2 - camera.x) / camera.scale),
        y = Math.round((box.height / 2 - camera.y) / camera.scale);
      const n = createStep(kind, kind + i, x, y);
      let nearest = Infinity;
      for (let j = -10; j <= 10; j++)
        for (let k = -10; k <= 10; k++) {
          const px = x + j * 125,
            py = y + k * 62;
          const distance = j * j * 4 + k * k;
          if (
            distance < nearest &&
            flow.nodes.every(
              (o) => Math.abs(o.x - px) > 245 || Math.abs(o.y - py) > 106,
            )
          ) {
            n.x = px;
            n.y = py;
            nearest = distance;
          }
        }
      const next = { ...flow, nodes: [...flow.nodes, n] };
      return change(next, {
        selection: [n.id],
        source: "",
        camera: fit(next, box),
        hand: false,
      });
    }
    case "delete": {
      if (!node || node.kind === "start") return [];
      const nodes = flow.nodes
        .filter((n) => n !== node)
        .map((n) => ({
          ...n,
          actions: n.actions.map((a) =>
            a.to === selected ? { ...a, to: "" } : a,
          ),
        }));
      return change({ ...flow, nodes });
    }
    case "drag":
      return update({ drag: msg.payload as Editor["drag"] });
    case "move": {
      const movement = msg.payload as Movement;
      if (!movement.dx && !movement.dy) return update({ drag: undefined });
      return change(translate(flow, movement), { selection: movement.ids });
    }
  }
  return [];
}
