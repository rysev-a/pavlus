/**
 * The main pages and shared navigation of the pavlus site.
 *
 * - index.html — the start page: hero, motivation, and the interactive
 *   six-actors diagram with play/pause/step controls
 * - docs.html — the documentation: template engine, core, plugins
 * - about.html — the concept grid, the project story, and links
 *
 * Everything is generated: the code, the AST listings, the vnodes and the
 * patches come from running the real compiler (see run.ts); the diagrams are
 * generated SVG (see diagrams.ts).
 */

import {
  child,
  fragment,
  asset,
  header,
  siteOverview,
  version,
  render,
  directory,
} from "./components.ts";
import type { FlowStep } from "./diagrams.ts";
import {
  codeLines,
  gutterStart,
  highlighted,
  hlPavlus,
  hlTs,
} from "./highlight.ts";
import { compilerFigure } from "./compiler-figure.ts";
import type { Compiled } from "./run.ts";
import { esc, type Svg } from "./svg.ts";

/** The pages are published on their own, so links into the repository go to GitHub. */
const REPO = "https://github.com/rysev-a/pavlus";
export function quickStartCommands(type: "frontend" | "backend" | "fullstack" = "frontend") {
  return `git clone ${REPO}.git
cd pavlus
npm ci
npx pavlus new my-app --${type}
cd my-app
npm run dev`;
}

export interface DemoPatchGroup {
  label: string;
  json: string;
}

export interface Excerpt {
  code: string;
  /** True line offset of the first line in its source file. */
  from: number;
}

export interface DocsInput {
  server: { routes: string; handler: string };
  pipeline: Compiled;
  examples: Compiled[];
  /** The static pure-concept diagram — it stays on the docs page. */
  pureConcept: string;
  /** The interactive flow walkthrough — the same one as on the start page. */
  flowSvg: string;
  flowSteps: FlowStep[];
  counter: {
    svg: string;
    patches: DemoPatchGroup;
    template: string;
    app: string;
  };
  users: {
    svg: string;
    patches: DemoPatchGroup[];
    template: string;
    app: string;
  };
  excerpts: {
    core: Excerpt;
    storeApply: Excerpt;
    storeChange: Excerpt;
    httpType: Excerpt;
    httpRun: Excerpt;
    domHandler: Excerpt;
    domApply: Excerpt;
    storeAnswer: Excerpt;
    childPaint: Excerpt;
    loggerType: Excerpt;
    loggerPlugin: Excerpt;
    timeType: Excerpt;
    wsType: Excerpt;
    wsFrames: Excerpt;
    outletShell: Excerpt;
    embedValue: Excerpt;
    routingDecl: Excerpt;
    pluginDispatch: Excerpt;
    pluginType: Excerpt;
  };
}

export interface StartInput {
  callCount: number;
  overview: string;
  /** pureConceptFlowSvg() output. */
  flowSvg: string;
  /** FLOW_STEPS. */
  flowSteps: FlowStep[];
}

const esc2 = esc;

type Lang = "pavlus" | "ts";

interface PreOpts {
  cls?: string;
  /** Highlight with a line-number gutter showing true offsets. */
  lang?: Lang;
  /** Line number of the first line in its source file (default 1). */
  from?: number;
}

export function pre(title: string, code: string, opts: PreOpts = {}): string {
  const cls = opts.cls ? ` ${opts.cls}` : "";
  let body: string;
  if (opts.lang) {
    const html = opts.lang === "pavlus" ? hlPavlus(code) : hlTs(code);
    const from = opts.from ?? 1;
    body = `<code class="hl" style="${gutterStart(from)}">${codeLines(html)}</code>`;
  } else {
    body = `<code>${highlighted(title, code)}</code>`;
  }
  return `<div class="codecard${cls}"><div class="codecard-title">${esc2(title)}</div><pre>${body}</pre></div>`;
}

function figure(svg: Svg | string, caption?: string): string {
  const body = typeof svg === "string" ? svg : svg.toString();
  return `<figure class="diagram">${body}${caption ? `<figcaption>${esc2(caption)}</figcaption>` : ""}</figure>`;
}

/* ------------------------------------------------------------------ */
/* shared chrome                                                       */
/* ------------------------------------------------------------------ */

export function chrome(opts: {
  title: string;
  description: string;
  active:
    | "home"
    | "intro"
    | "development"
    | "guide"
    | "docs"
    | "about"
    | "guides"
    | "backend"
    | "drag-drop"
    | "performance"
    | "routing"
    | "rust"
    | "orbit"
    | "orbit-guide"
    | "workshop"
    | "devtools";
  body: string;
  css?: string;
  scripts?: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>${esc2(opts.title)}</title>
<meta name="description" content="${esc2(opts.description)}">
<style>
:root {
  --ink: #1f2430; --muted: #667085; --faint: #98a2b3;
  --border: #d4d9e0; --bg: #fbfcfe; --panel: #ffffff;
  --msg: #2563eb; --effect: #7c3aed; --state: #059669; --dom: #d97706; --net: #0ea5e9;
  --code-bg: #0f172a; --code-text: #e2e8f0; --accent: #4f46e5;
}
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.65 -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: var(--ink); background: var(--bg); }
.wrap { max-width: 1280px; margin: 0 auto; padding: 0 28px; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
h1 { font-size: 40px; line-height: 1.15; margin: 0 0 12px; letter-spacing: -0.02em; }
h2 { font-size: 27px; margin: 0 0 8px; letter-spacing: -0.01em; }
h3 { font-size: 16px; margin: 28px 0 10px; color: var(--ink); }
p { margin: 8px 0 14px; }
.hero { padding: 56px 0 36px; }
.hero .lead { font-size: 18px; color: var(--muted); max-width: 860px; }
#why .flow { white-space: pre; background: var(--code-bg); color: var(--code-text); font-family: ui-monospace, Menlo, monospace; font-size: 12.5px; line-height: 1.5; padding: 18px 22px; border-radius: 12px; margin: 22px 0 0; overflow-x: auto; }
.layout { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 36px; align-items: start; }
@media (max-width: 1080px) {
  .layout { grid-template-columns: minmax(0, 1fr); gap: 0; }
}
.content { min-width:0; overflow-wrap:anywhere; }
@media (max-width:710px) {
  .wrap { padding:0 14px; }
  h1 { font-size:32px; }
  h2 { font-size:23px; }
  table.t { display:block; overflow-x:auto; }
}
.part { margin: 56px 0 0; padding: 34px 0 6px; border-top: 2px solid var(--border); }
.part-badge { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); background: #eef2ff; border: 1px solid #dfe3ff; padding: 3px 10px; border-radius: 999px; margin-bottom: 10px; }
.sec-head { margin-bottom: 6px; }
section.example { margin: 48px 0; padding-top: 8px; }
figure.diagram { margin: 18px 0 8px; }
figure.diagram svg { width: 100%; height: auto; display: block; background: #f6f8fa; border: 1px solid var(--border); border-radius: 14px; }
figcaption { font-size: 12.5px; color: var(--muted); padding: 8px 4px 0; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
.grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; align-items: start; }
.stack { display: grid; grid-template-columns:minmax(0,1fr); gap: 16px; align-content: start; }
@media (max-width: 980px) { .grid2, .grid3 { grid-template-columns: minmax(0,1fr); } }
.codecard { min-width: 0; overflow-wrap: anywhere; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--panel); }
.codecard-title { font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; font-weight: 700; color: var(--muted); padding: 9px 14px; border-bottom: 1px solid var(--border); background: #f2f5f9; }
.codecard pre { margin: 0; padding: 13px 14px; background: var(--code-bg); color: var(--code-text); font: 12px/1.55 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-y: auto; max-height: 420px; }
.codecard pre.scroll { max-height: 560px; }
.codecard .tiny { font-size: 11.5px; color: var(--muted); margin: 8px 12px; }
pre code.hl { display: block; }
pre code.hl .line { display: block; min-height: 1.55em; counter-increment: ln; }
pre code.hl .line::before { content: counter(ln); display: inline-block; width: 3ch; margin-right: 14px; text-align: right; color: #52607a; user-select: none; }
.codecard pre code.hl .line { position: relative; padding-inline-start: calc(7ch + 14px); text-indent: -4ch; }
.codecard pre code.hl .line::before { position: absolute; inset-inline-start: 0; text-indent: 0; }
pre.patches { margin: 10px 0 0; padding: 14px 16px; background: var(--code-bg); color: var(--code-text); font: 12px/1.6 ui-monospace, Menlo, monospace; border-radius: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.steps-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
.step-btn { font: 12.5px -apple-system, 'Segoe UI', sans-serif; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--panel); color: var(--ink); cursor: pointer; }
.step-btn:hover { border-color: var(--accent); }
.step-btn.on { background: var(--accent); border-color: var(--accent); color: #fff; }
.steps-note { font-size: 12.5px; color: var(--muted); }
.steps-note code { color: var(--accent); margin-left:4px; }
ul.notes { margin: 14px 0 0; padding-left: 20px; font-size: 13.5px; color: var(--muted); }
ul.notes li { margin: 4px 0; }
ul.notes code, p code, .tiny code, td code, li code { font-family: ui-monospace, Menlo, monospace; font-size: 0.92em; background: #eef1f6; border: 1px solid #e2e6ee; border-radius: 5px; padding: 1px 5px; color: var(--ink); }
table.t { width:100%; max-width:100%; border-collapse: collapse; margin: 12px 0; font-size: 13.5px; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; }
table.t th { text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); background: #f2f5f9; }
table.t th, table.t td { padding: 9px 14px; border-bottom: 1px solid var(--border); vertical-align: top; }
table.t tr:last-child td { border-bottom: none; }
.pure-list { padding-left: 20px; }
.concept-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 20px 0 0; }
@media (max-width: 980px) { .concept-grid { grid-template-columns: 1fr; } }
.concept { border: 1px solid var(--border); border-radius: 12px; background: var(--panel); padding: 14px 16px; }
.concept b { font-size: 14px; }
.concept p { font-size: 13px; color: var(--muted); margin: 6px 0 0; }
.concept .k { display:block; font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: var(--accent); }
footer.site { margin: 64px 0 0; border-top: 1px solid var(--border); padding: 26px 0 46px; font-size: 13px; color: var(--muted); }
.site a.brand { color: var(--ink); }
.site nav a.on { color: var(--accent); font-weight: 600; }
.page-head { padding: 44px 0 4px; }
.page-head .lead { color: var(--muted); font-size: 15.5px; max-width: 900px; margin: 10px 0 0; }
.motivation { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin: 22px 0 0; }
@media (max-width: 980px) { .motivation { grid-template-columns: 1fr; } }
.cta-row { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 26px; }
.cta { display: inline-block; padding: 10px 18px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel); font-weight: 600; font-size: 14px; }
.cta.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.cta:hover { text-decoration: none; border-color: var(--accent); }
.flowviz { border: 1px solid var(--border); border-radius: 14px; background: #f6f8fa; overflow: hidden; }
.flowviz > svg { width: 100%; height: auto; display: block; }
.fv-bar { display: flex; gap: 8px; align-items: center; padding: 10px 14px; background: var(--panel); border-top: 1px solid var(--border); flex-wrap: wrap; }
.fv-btn { font: 12.5px -apple-system, 'Segoe UI', sans-serif; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--border); background: var(--panel); color: var(--ink); cursor: pointer; }
.fv-btn:hover { border-color: var(--accent); }
.fv-btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.fv-caption { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; padding: 10px 16px 14px; background: var(--panel); border-top: 1px solid var(--border); font-size: 13.5px; color: var(--muted); min-height: 92px; }
.fv-counter { font-weight: 700; color: var(--ink); font-size: 12px; white-space: nowrap; }
.fv-label { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: var(--accent); }
/* hero flowviz: one svg — the toy browser and the server are drawn into it */
.fv-phase { font-size: 11px; font-weight: 700; color: var(--accent); background: #eef2ff; border: 1px solid #dfe3ff; border-radius: 999px; padding: 3px 10px; white-space: nowrap; }
/* the server inside the svg flashes green while the browser talks to it */
rect[data-node="server"].on { stroke: #16a34a; }
/* the step dots live inside the svg's devtools — clickable svg circles */
#fv-dots-g circle { cursor: pointer; }
#fv-dots-g circle.on { fill: #6366f1; stroke: #6366f1; }
${opts.css?.trimEnd() ?? ""}

${asset("path.css")}
${asset("navigation.css")}
${asset("public.css")}
${asset("syntax.css")}
</style>
</head>
<body>
${header(opts.active === "home" ? "index.html" : opts.active + ".html")}
${opts.body}
${render("footer", { version })}
${opts.scripts ?? ""}
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* the common flowviz — one svg: the diagram with the toy browser and   */
/* the server drawn into it, the controls under it, the caption below   */
/* ------------------------------------------------------------------ */

function flowvizStage(flowSvg: string): string {
  return `<div class="flowviz">
      ${flowSvg}
      <div id="flow-controls"></div>
    </div>`;
}

function flowvizScripts(flowStepsJson: string): string {
  return `<script type="application/json" id="flow-steps">${flowStepsJson}</script>`;
}

/* ------------------------------------------------------------------ */
/* sample code for the "your own plugin" guide                         */
/* ------------------------------------------------------------------ */

const SAMPLE_RANDOM = `import type { Effect, Message, Plugin, Dispatch } from "@pavlus/client";

export type RandomEffect = Effect & {
  plugin: "random";
  type: "int";
  as: string; // the message id that receives the rolled value
  min: number;
  max: number;
};

// the effector — same role as store.set(...) or http.request(...)
export function randomInt(e: Omit<RandomEffect, "plugin" | "type">): RandomEffect {
  return { plugin: "random", type: "int", ...e };
}

export function randomPlugin(): Plugin<RandomEffect> {
  return {
    handle(effect: RandomEffect, dispatch: Dispatch) {
      const span = effect.max - effect.min + 1;
      const value = effect.min + Math.floor(Math.random() * span);
      // dirty work done — the answer re-enters the loop as a message
      dispatch({ id: effect.as, payload: value });
    },
  };
}`;

const SAMPLE_USAGE = `import { Component, createApp, type Message } from "@pavlus/client";
import { createStorePlugin, storeEffector as store } from "@pavlus/client/plugins/store";
import { randomInt, randomPlugin } from "./random-plugin";

class Dice extends Component<{ dice: number }> {
  roll() {
    return [randomInt({ as: "rolled", min: 1, max: 6 })];
  }
  rolled(msg: Message, _state: { dice: number }) {
    return [store.set("dice", msg.payload)];
  }
}

const dice = createApp({
  app: new Dice(),
  plugins: { store: createStorePlugin({ dice: 0 }), random: randomPlugin() },
});
dice.dispatch({ id: "roll" });`;

const SAMPLE_PERSIST = `import type { Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { localStorageEffector as storage } from "@pavlus/client/plugins/localstorage";

function settings(message: Message, state: { theme: string }) {
  if (message.id === "toggleTheme") {
    const theme = state.theme === "dark" ? "light" : "dark";
    return [store.set("theme", theme, { onSuccess: "themeChanged" })];
  }
  if (message.id === "themeChanged") {
    return [storage.save("theme", state.theme)];
  }
  return [];
}`;

// the last line contains a template literal, so its backtick and \${ are escaped
const SAMPLE_TEST = `const received: Message[] = [];
randomPlugin().handle(
  randomInt({ as: "rolled", min: 1, max: 6 }),
  (message) => received.push(message),
);

const value = received[0].payload as number;
if (value < 1 || value > 6) throw new Error(\`out of range: \${value}\`);`;

/* ------------------------------------------------------------------ */

export function renderDocsPage(input: DocsInput, client: string): string {
  // users demo patch tabs
  const groups = Object.fromEntries(
    [input.pipeline, ...input.examples].map((c) => [
      c.ex.id,
      c.steps.map(({ label, json }) => ({ label, json })),
    ]),
  );
  groups["users-demo"] = input.users.patches;

  const dataJson = JSON.stringify(groups).replace(/</g, "\\u003c");

  const body = render("reference", {
    version,
    starters: (["frontend", "backend", "fullstack"] as const).map((id) => ({
      id,
      label: id[0].toUpperCase() + id.slice(1),
      frontend: id === "frontend",
      fullstack: id === "fullstack",
      commands: fragment(highlighted("Terminal", quickStartCommands(id))),
    })),
    greeting: fragment(highlighted("JSON", '{\n  "message": "Hello from Pavlus!"\n}')),
    directory: directory(),
    routes: fragment(
      pre("backend/routes.ts", input.server.routes, { lang: "ts" }),
    ),
    handler: fragment(
      pre("backend/projects.ts", input.server.handler, { lang: "ts" }),
    ),
    repo: REPO,
    terminal: fragment(pre("Terminal", "npm ci\nnpm run dev -w flow-example")),
    card: fragment(
      pre(
        "Card handler",
        'store.update<CardState>((draft) => {\n  draft.title = "Saved";\n}, { onSuccess: "renamed" })',
        { lang: "ts" },
      ),
    ),
    pipeline: fragment(compilerFigure(input.pipeline)),
    diagrams: child("compiler-lab", {
      id: "compiler-diagrams",
      title: "Compiler diagrams",
      path: "compiler/details/index.html",
      intro: "Choose a template and step through the parser. Switch views at any step to see how the same expression becomes a DOM patch.",
    }),
    lists: child("compiler-lab", {
      id: "keyed-lists",
      title: "Keyed lists",
      path: "compiler/lists/index.html",
      intro: "Move a row and edit a name. Then copy all rows and compare how many names the compiler checks and how many patches it produces.",
    }),
    nested: child("compiler-lab", {
      id: "nested-rows",
      title: "Nested rows",
      path: "compiler/keys/index.html",
      intro: "Move a card and edit its label. Follow the text position from Label through Card to Board, then check which DOM nodes were reused.",
    }),
    examples: input.examples.map((c, index) => ({
      id: c.ex.id,
      keyed: c.ex.id === "list",
      title: c.ex.title,
      number: index + 1,
      intro: fragment(c.ex.intro),
      figure: fragment(compilerFigure(c)),
      notes: c.ex.notes.map((note, i) => ({ id: i, body: fragment(note) })),
    })),
    shell: fragment(
      pre(
        "the shell — applications/diagram-programming/app/app.pavlus",
        input.excerpts.outletShell.code,
        { lang: "pavlus", from: input.excerpts.outletShell.from },
      ),
    ),
    table: fragment(
      pre(
        "the routing table — applications/diagram-programming/app/app.ts",
        input.excerpts.routingDecl.code,
        { lang: "ts", from: input.excerpts.routingDecl.from },
      ),
    ),
    embed: fragment(
      pre(
        "embed by value — framework/client/src/compiler/__fixtures__/embed-dynamic.pavlus",
        input.excerpts.embedValue.code,
        { lang: "pavlus", from: input.excerpts.embedValue.from },
      ),
    ),
    concept: fragment(
      figure(
        input.pureConcept,
        "Messages flow in (blue), effects flow out (violet), state flows green, DOM work amber, network cyan. The application island never talks to the browser directly — ever.",
      ),
    ),
    demo: fragment(flowvizStage(input.flowSvg)),
    handleMessage: fragment(
      pre(
        "handleMessage · framework/core/src/engine.ts",
        input.excerpts.core.code,
        {
          lang: "ts",
          from: input.excerpts.core.from,
        },
      ),
    ),
    counterDiagram: fragment(figure(input.counter.svg)),
    counterTemplate: fragment(
      pre("counter.pavlus", input.counter.template, { lang: "pavlus" }),
    ),
    counterCode: fragment(pre("counter.ts", input.counter.app, { lang: "ts" })),
    counterJson: fragment(highlighted("JSON", input.counter.patches.json)),
    usersDiagram: fragment(figure(input.users.svg)),
    usersTemplate: fragment(
      pre("users.pavlus", input.users.template, { lang: "pavlus" }),
    ),
    usersCode: fragment(pre("users.ts", input.users.app, { lang: "ts" })),

    scopedUpdate: fragment(
      pre(
        "Applying a scoped update — framework/client/src/plugins/store/mod.ts",
        input.excerpts.storeApply.code,
        {
          lang: "ts",
          from: input.excerpts.storeApply.from,
        },
      ),
    ),
    undo: fragment(
      pre(
        "recording + undo — framework/client/src/plugins/store/mod.ts",
        input.excerpts.storeChange.code,
        {
          lang: "ts",
          from: input.excerpts.storeChange.from,
        },
      ),
    ),
    storeSurface: fragment(
      pre(
        "the whole surface — framework/client/src/plugins/http/mod.ts",
        input.excerpts.httpType.code,
        {
          lang: "ts",
          from: input.excerpts.httpType.from,
        },
      ),
    ),
    fetchCode: fragment(
      pre(
        "fetch + reply — framework/client/src/plugins/http/mod.ts",
        input.excerpts.httpRun.code,
        {
          lang: "ts",
          from: input.excerpts.httpRun.from,
        },
      ),
    ),
    listeners: fragment(
      pre(
        "listeners are data — framework/client/src/plugins/dom/mod.ts",
        input.excerpts.domHandler.code,
        {
          lang: "ts",
          from: input.excerpts.domHandler.from,
        },
      ),
    ),
    domPatches: fragment(
      pre(
        "patches → DOM — framework/client/src/plugins/dom/mod.ts",
        input.excerpts.domApply.code,
        {
          lang: "ts",
          from: input.excerpts.domApply.from,
        },
      ),
    ),
    write: fragment(
      pre(
        "a write answers its states — framework/client/src/plugins/store/mod.ts",
        input.excerpts.storeAnswer.code,
        {
          lang: "ts",
          from: input.excerpts.storeAnswer.from,
        },
      ),
    ),
    paint: fragment(
      pre(
        "the shell paints itself — applications/diagram-programming/app/app.ts",
        input.excerpts.childPaint.code,
        {
          lang: "ts",
          from: input.excerpts.childPaint.from,
        },
      ),
    ),
    log: fragment(
      pre(
        "the log effect — framework/client/src/plugins/logger/mod.ts",
        input.excerpts.loggerType.code,
        { lang: "ts", from: input.excerpts.loggerType.from },
      ),
    ),
    logger: fragment(
      pre(
        "the whole plugin — framework/client/src/plugins/logger/mod.ts",
        input.excerpts.loggerPlugin.code,
        { lang: "ts", from: input.excerpts.loggerPlugin.from },
      ),
    ),
    time: fragment(
      pre(
        "the time effects — framework/client/src/plugins/time/mod.ts",
        input.excerpts.timeType.code,
        { lang: "ts", from: input.excerpts.timeType.from },
      ),
    ),
    ws: fragment(
      pre(
        "the ws effects — framework/client/src/plugins/ws/mod.ts",
        input.excerpts.wsType.code,
        { lang: "ts", from: input.excerpts.wsType.from },
      ),
    ),
    frames: fragment(
      pre(
        "frames become messages — framework/client/src/plugins/ws/mod.ts",
        input.excerpts.wsFrames.code,
        { lang: "ts", from: input.excerpts.wsFrames.from },
      ),
    ),
    plugin: fragment(
      pre(
        "Plugin — framework/core/src/types.ts",
        input.excerpts.pluginType.code,
        { lang: "ts", from: input.excerpts.pluginType.from },
      ),
    ),
    context: fragment(
      pre(
        "Dispatch — framework/core/src/types.ts",
        input.excerpts.pluginDispatch.code,
        { lang: "ts", from: input.excerpts.pluginDispatch.from },
      ),
    ),
    custom: fragment(
      pre(
        "a minimal custom plugin — sample code, not sliced from the repo",
        SAMPLE_RANDOM,
        { lang: "ts" },
      ),
    ),
    usage: fragment(
      pre("using it — sample code", SAMPLE_USAGE, { lang: "ts" }),
    ),
    persistence: fragment(
      pre("settings.ts", SAMPLE_PERSIST, {
        lang: "ts",
      }),
    ),
    test: fragment(
      pre("Test a plugin with one callback", SAMPLE_TEST, {
        lang: "ts",
      }),
    ),
  });

  const flowStepsJson = JSON.stringify(input.flowSteps).replace(
    /</g,
    "\\u003c",
  );

  return chrome({
    title: "Pavlus — documentation",
    description:
      "pavlus documentation: the template engine, the core message loop, and every plugin — generated from the real compiler output.",
    active: "docs",
    css: asset("compiler-figure.css") + asset("guides.css"),
    body,
    scripts:
      `<script type="application/json" id="steps-data">${dataJson}</script>` +
      flowvizScripts(flowStepsJson) +
      client,
  });
}

/* ------------------------------------------------------------------ */

export function renderStartPage(input: StartInput, client: string): string {
  const flowStepsJson = JSON.stringify(input.flowSteps).replace(
    /</g,
    "\\u003c",
  );

  const body = render("landing", {
    hero: child("hero", {
      version,
      callCount: input.callCount,
      releaseUrl: `${REPO}/releases/tag/release/${version}`,
      image: "data:image/svg+xml;base64," + input.overview,
    }),
    overview: siteOverview(),
    demo: fragment(flowvizStage(input.flowSvg)),
    principles: child("principles", {
      diagram: `DOM event / HTTP reply / timer / WS frame
        │  plugins turn the outside world into messages
        ▼
  core:  app(message) → effects[]      ← pure, deterministic
        │  effects are plain data
        ▼
  plugins: dom · store · http · ws · time · logger · router · yours`,
    }),
  });

  return chrome({
    title: "Pavlus · Traceable applications in TypeScript and Rust",
    description:
      "Build with pure handlers, compiled views and plugins. Follow a click from browser to PostgreSQL in TypeScript and explore Rust and Wasm delivery.",
    active: "home",
    body,
    scripts: flowvizScripts(flowStepsJson) + client,
  });
}

/* ------------------------------------------------------------------ */

export function renderAboutPage(): string {
  const concepts = [
    [
      "Message",
      "{ id, payload?, event?, ctx?, injected? }",
      "A click, HTTP reply or timer tick expressed as input to the application.",
    ],
    [
      "Effect",
      "{ plugin, type, … }",
      "A description of the work a plugin should perform.",
    ],
    [
      "Handler",
      "app(message)",
      "A function that decides which effects to return for this message.",
    ],
    [
      "Plugin",
      "{ handle, injectMessage?, … }",
      "The code that performs an effect and can dispatch a reply.",
    ],
    [
      "View",
      "{ render, diff, meta }",
      "A compiled template that describes the first screen and subsequent updates.",
    ],
    [
      "Patch",
      '{ op: "text", … }',
      "One edit, such as changing the text of an existing node.",
    ],
  ].map(([name, signature, description]) => ({ name, signature, description }));
  const links = [
    ["Docs", "docs.html", "Template engine, core and plugins"],
    ["Core", "docs.html#core", "The message loop"],
    [
      "Framework",
      REPO + "/blob/main/framework/README.md",
      "framework/README.md",
    ],
    [
      "Architecture",
      REPO + "/blob/main/framework/docs/architecture.md",
      "framework/docs/architecture.md",
    ],
    [
      "Reference application",
      REPO + "/tree/main/applications/diagram-programming/",
      "Flow Studio and Visual Builder",
    ],
    [
      "Package",
      "https://www.npmjs.com/package/@pavlus/client",
      "@pavlus/client",
    ],
  ].map(([name, href, label]) => ({ name, href, label }));
  const body = render("about", { concepts, links });

  return chrome({
    title: "Pavlus — about",
    description: "What pavlus is, how it is built, and where to read next.",
    active: "about",
    css: `
      #review { max-width: 76ch; font-size: 16px }
      #review h3 { font-size: 20px; line-height: 1.35 }
      #review table { width: 100%; font-size: 15px }
      #review code { font-size: .88em }
      #review p code { padding: 0; border: 0; background: transparent; color: #4338ca }
      #review th { white-space: nowrap }
      #review td:first-child { line-height: 2 }
      @media (max-width: 600px) {
        #review table { display: table; font-size: 13px }
        #review th, #review td { padding: 8px 6px; overflow-wrap: anywhere }
      }
    `,
    body,
  });
}
