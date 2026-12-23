import { acceptsActions, check, kinds, required, type Kind } from "./graph.ts";
import { translate, wires } from "./layout.ts";
import type { Editor } from "./editor.ts";
import { nodeIcons } from "./icons.ts";
import { compile } from "./compiler.ts";

const palette = Object.entries(kinds)
  .slice(1)
  .map(([id, k]) => ({ id, ...k }));
const markers = ["gray", "blue"].map((color) => ({
  color,
  arrow: "arrow-" + color,
  back: "back-" + color,
}));
const subtitle: Partial<Record<Kind, string>> = {
  check: "session.get",
  save: "session.set",
  request: "POST /login",
  logout: "session.clear",
};
const descriptions: Partial<Record<Kind, string>> = {
  custom: "Use a message ID like order.approved.",
  check: "Continue according to the current session.",
  request: "Send the form to the sign-in endpoint.",
  save: "Start a session for the verified user.",
  logout: "Discard the current session.",
  start: "The first message when the app opens.",
  dashboard: "This screen requires a signed-in user.",
};
export function source(s: Editor) {
  if (s.source === "json") return JSON.stringify(s.flow, null, 2);
  const errors = check(s.flow);
  return errors.length
    ? errors.map((e) => "// " + e.text).join("\n")
    : compile(s.flow);
}
// Source stays plain text in the template, including imported screen labels.
function tokens(code: string) {
  if (code.length > 90000) return [{ text: code, kind: "plain" }];
  const pattern =
    /\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b(?:export|const|function|return|switch|break|case|if|import|from|type|typeof)\b|\b(?:true|false|\d+)\b/g;
  const result = [];
  let offset = 0;
  for (const match of code.matchAll(pattern)) {
    const text = match[0],
      start = match.index;
    if (start > offset)
      result.push({ text: code.slice(offset, start), kind: "plain" });
    result.push({
      text,
      kind: text.startsWith("//")
        ? "comment"
        : text.startsWith('"')
          ? "string"
          : /^(true|false|\d+)/.test(text)
            ? "value"
            : "keyword",
    });
    offset = start + text.length;
  }
  result.push({ text: code.slice(offset), kind: "plain" });
  return result;
}
export function present(s: Editor) {
  const { camera: c, selection, menu, link, drag, marquee } = s;
  const flow = drag ? translate(s.flow, drag) : s.flow;
  const active = new Set(marquee?.ids ?? drag?.ids ?? selection);
  const selected = selection.length === 1 ? selection[0] : "";
  const nodes = flow.nodes.map((n) => ({
    ...n,
    ...kinds[n.kind],
    name: n.name || "Untitled",
    icon: n.icon ?? kinds[n.kind].icon,
    editablePath: acceptsActions(n.kind),
    sub: acceptsActions(n.kind) ? n.path || "Add URL" : subtitle[n.kind],
    pos: "left:" + n.x + "px;top:" + n.y + "px",
    start: n.kind === "start",
    active: active.has(n.id),
  }));
  const current = nodes.find((n) => n.id === selected);
  const actions =
    current?.actions.map((a) => {
      const dst = nodes.find((n) => n.id === a.to);
      return {
        ...a,
        optional: !required(current.kind, a.id),
        connecting: link?.action === a.id,
        icon: dst?.icon ?? "link",
        tone: dst?.tone ?? "gray",
        options: nodes
          .filter((n) => !n.start)
          .map((n) => ({ id: n.id, name: n.name, selected: n.id === a.to })),
      };
    }) ?? [];
  const errors = check(flow);
  const custom = current?.kind === "custom";
  const edges = wires(flow, selected).map((e) => ({
    ...e,
    link: { from: e.from, action: e.action },
  }));
  const edge = edges.find(
    (e) => e.from === selected && menu === "label:" + e.action,
  );
  const x = c.x + (current?.x ?? 0) * c.scale;
  const y = c.y + (current?.y ?? 0) * c.scale;
  const editing = menu === "name" || menu === "path" || !!edge;
  const tools = current && !s.hand && !s.source && !link && !marquee && !drag;
  const ratio = c.scale < 0.65 ? 1 : Math.max(0.82, Math.min(1, c.scale));
  const gap = (current?.start ? 27 : 42) * c.scale + 6 * ratio;
  const toolTop = y - gap - 34 * ratio;
  const minTop = x < 460 ? 72 : 6;
  let toolbarY = toolTop >= minTop ? toolTop : y + gap;
  // At overview zoom a full-size toolbar can hide an entire row of steps.
  if (tools && c.scale < 0.65) {
    const top =
      c.y + Math.min(...nodes.map((n) => n.y - (n.start ? 27 : 42))) * c.scale;
    if (top - 43 >= minTop) toolbarY = top - 43;
  }
  // Anchor editors in board pixels so that small zoom levels still have usable controls.
  const at = (x: number, y: number) => `--x:${x}px;--y:${y}px`;
  const fieldPos = edge
    ? at(c.x + edge.x * c.scale, c.y + edge.y * c.scale)
    : at(x, y + (current?.start ? 0 : menu === "name" ? -10 : 14) * c.scale);
  const menuAbove = y > s.box.height / 2;
  const menuY = y + (menuAbove ? -gap : gap);
  const room = menuAbove ? menuY : s.box.height - menuY;

  return {
    ...s,
    nodes,
    actions,
    current,
    palette,
    markers,
    errors,
    edges,
    edge,
    tools:
      tools &&
      !editing &&
      menu !== "icons" &&
      menu !== "actions" &&
      x >= 0 &&
      x <= s.box.width &&
      y >= 0 &&
      y <= s.box.height,
    toolsPos: at(x, toolbarY) + `;--ratio:${ratio}`,
    fieldPos,
    editing: tools && editing,
    editName: menu === "name",
    iconMenu: tools && menu === "icons",
    actionsMenu: tools && menu === "actions",
    menuAbove,
    popPos: at(x, menuY) + `;--room:${Math.max(120, room - 12)}px`,
    icons: Object.entries(nodeIcons).map(([id, label]) => ({
      id,
      label,
      active: id === current?.icon,
    })),
    multi: active.size > 1,
    selectedCount: active.size,
    marqueeStyle: marquee
      ? `left:${marquee.x}px;top:${marquee.y}px;width:${marquee.width}px;height:${marquee.height}px`
      : "",
    canDelete: current && !current.start,
    description: current && descriptions[current.kind],
    hasActions: !!actions.length,
    standalone: !nodes.some((n) => n.kind === "custom"),
    actionTitle: custom ? "Messages" : "Actions",
    actionLabel: custom ? "Message ID" : "Action label",
    emptyActions: custom
      ? "Add a message to continue, or leave this as the final step."
      : "Add an action to link another step.",
    canAdd: current && acceptsActions(current.kind) && actions.length < 32,
    tokens: s.source ? tokens(source(s)) : [],
    diagram: !s.source,
    ts: s.source === "ts",
    json: s.source === "json",
    project: menu === "project",
    addMenu: menu === "add",
    exportMenu: menu === "export",
    issues: menu === "issues",
    valid: !errors.length,
    status: errors.length
      ? errors.length + (errors.length === 1 ? " issue" : " issues")
      : "Valid flow",
    selectTool: !s.hand,
    linking: !!link,
    linkLabel: actions.find((a) => a.connecting)?.label,
    noUndo: !s.past.length,
    noRedo: !s.future.length,
    zoom: Math.round(c.scale * 100),
    world:
      "transform:translate(" + c.x + "px," + c.y + "px) scale(" + c.scale + ")",
    grid: "background-position:" + c.x + "px " + c.y + "px",
  };
}
