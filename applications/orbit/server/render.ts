import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { toHtml, type View, type VNode } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import type { LiveFrame } from "@pavlus/client/live";
import { livePatches } from "@pavlus/client/ssr";
import type { model } from "./models.ts";

type Model = Awaited<ReturnType<typeof model>>;
const compiled = new Map<string, View>();
// Filenames are fixed in the server model. No user-authored template source.
export function template(name: string) {
  let view = compiled.get(name);
  if (!view) {
    const source = readFileSync(
      new URL("../views/" + name + ".pavlus", import.meta.url),
      "utf8",
    );
    view = compileToView(source);
    compiled.set(name, view);
  }
  return view;
}
type Region = { slot: string; view: View; state: object; key: string };
export function regions(m: Model): Region[] {
  return [
    {
      slot: "top",
      key: "top-" + m.shell.q,
      view: template("top"),
      state: m.shell,
    },
    { slot: "side", key: "side", view: template("side"), state: m.shell },
    { slot: "page", key: m.identity, view: template(m.view), state: m.data },
    { slot: "rail", key: "rail", view: template("rail"), state: m.shell },
    { slot: "player", key: "player", view: template("player"), state: m.shell },
  ];
}
export function html(r: Region) {
  return toHtml(r.view.render(r.state), { live: true });
}
export function fingerprint(sections: string[]) {
  return createHash("sha256")
    .update(JSON.stringify(sections))
    .digest("base64url")
    .slice(0, 20);
}
export function changes(
  next: Region[],
  prev: Region[] | undefined,
  version?: string,
) {
  const blocks: LiveFrame["blocks"] = [];
  if (!prev) {
    const content = next.map(html);
    if (version !== fingerprint(content))
      next.forEach((r, i) => blocks.push({ slot: r.slot, html: content[i] }));
  } else
    next.forEach((r, i) => {
      const old = prev[i];
      if (r.key !== old.key || r.view !== old.view)
        blocks.push({ slot: r.slot, html: html(r) });
      else {
        const patches = livePatches(r.view.diff(old.state, r.state));
        if (patches.length) blocks.push({ slot: r.slot, patches });
      }
    });
  return blocks;
}
// Match a browser event to an actual binding in the current server view.
// Database writes also enforce ownership in the statement itself.
export function bound(prev: Region[], event: string, key: unknown) {
  function contains(nodes: VNode[]): boolean {
    return nodes.some(
      (n) =>
        n.t === "el" &&
        (Object.values(n.events).some(
          (e) => e.id === event && (e.payload ?? null) === (key ?? null),
        ) ||
          contains(n.children)),
    );
  }
  return prev.some((r) => contains(r.view.render(r.state)));
}
export function documentOf(m: Model) {
  const parts = regions(m).map(html);
  const [top, side, page, rail, player] = parts;
  const title = toHtml([{ t: "text", text: m.title }]);
  return `<!doctype html>
<html lang="en" data-version="${fingerprint(parts)}" data-live="connecting">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Orbit</title><link rel="icon" href="/mark.svg">
<link rel="stylesheet" href="/orbit.css"><script type="module" src="/live.js"></script></head>
<body><header id="top">${top}</header>
<div class="layout"><aside id="side">${side}</aside><main id="page">${page}</main><aside id="rail">${rail}</aside></div>
<aside id="player">${player}</aside><div role="status" id="notice"></div><div class="offline">Reconnecting…</div>
<noscript>Live actions need JavaScript. You can still browse the pages.</noscript></body></html>`;
}
