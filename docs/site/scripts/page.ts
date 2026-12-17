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
  asset,
  header,
  learningPath,
  render,
  directory,
} from "./components.ts";
import type { FlowStep } from "./diagrams.ts";
import { codeLines, gutterStart, hlPavlus, hlTs } from "./highlight.ts";
import type { Compiled } from "./run.ts";
import { esc, type Svg } from "./svg.ts";

/** The pages are published on their own, so links into the repository go to GitHub. */
const REPO = "https://github.com/rysev-a/pavlus";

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
  pipeline: string;
  examples: { c: Compiled; svg: string }[];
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
    pluginCtx: Excerpt;
    pluginType: Excerpt;
  };
}

export interface StartInput {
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

function pre(title: string, code: string, opts: PreOpts = {}): string {
  const cls = opts.cls ? ` ${opts.cls}` : "";
  let body: string;
  if (opts.lang) {
    const html = opts.lang === "pavlus" ? hlPavlus(code) : hlTs(code);
    const from = opts.from ?? 1;
    body = `<code class="hl" style="${gutterStart(from)}">${codeLines(html)}</code>`;
  } else {
    body = `<code>${esc2(code)}</code>`;
  }
  return `<div class="codecard${cls}"><div class="codecard-title">${esc2(title)}</div><pre>${body}</pre></div>`;
}

function figure(svg: Svg | string, caption?: string): string {
  const body = typeof svg === "string" ? svg : svg.toString();
  return `<figure class="diagram">${body}${caption ? `<figcaption>${esc2(caption)}</figcaption>` : ""}</figure>`;
}

function stepsUi(exId: string, c: Compiled): string {
  const notes = c.ex.notes.map((n) => `<li>${n}</li>`).join("");
  return `
  <div data-example="${esc2(exId)}"></div>
  <ul class="notes">${notes}</ul>`;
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
    | "guide"
    | "docs"
    | "about"
    | "frontend"
    | "routing"
    | "rust"
    | "server"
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
aside.menu { position: sticky; top: 64px; max-height: calc(100vh - 76px); overflow: auto; font-size: 13.5px; padding: 4px 0 30px; }
.menu .group { font-size: 11px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); margin: 18px 0 4px; }
.menu .group:first-child { margin-top: 0; }
.menu .topics .group { color: var(--accent); }
.menu .group a { color: var(--accent); }
.menu a.item { display: block; padding: 3px 0 3px 14px; margin-left: 2px; border-left: 2px solid var(--border); color: var(--ink); }
.menu a.item:hover { color: var(--accent); border-left-color: var(--accent); text-decoration: none; }
@media (max-width: 1080px) {
  .layout { grid-template-columns: minmax(0,1fr); gap: 0; }
  aside.menu { position: sticky; top: 52px; z-index: 9; display: flex; align-items: baseline; gap: 4px 16px; max-height: none; white-space: nowrap; overflow-x: auto; border: 1px solid var(--border); border-radius: 10px; background: var(--panel); padding: 10px 16px; margin: 0 0 10px; box-shadow: 0 6px 18px rgba(31,36,48,0.06); }
  .menu .group, .menu a.item { white-space: nowrap; }
  .menu .topics { display: flex; gap: 16px; }
  .menu .topics .group { display: none; }
  .menu .group { margin: 0 2px 0 0; }
  .menu a.item { display: inline-block; padding: 0; margin: 0; border-left: 0; }
  section[id], h3[id] { scroll-margin-top: 116px; }
}
section[id], h3[id] { scroll-margin-top: 64px; }
.content { min-width:0; overflow-wrap:anywhere; }
@media (max-width:710px) {
  .wrap { padding:0 14px; }
  aside.menu { top:0; }
  .menu .topics { gap: 12px; font-size: 13px; }
  h1 { font-size:32px; }
  h2 { font-size:23px; }
  .article { overflow-wrap:anywhere; }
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
.codecard { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--panel); }
.codecard-title { font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; font-weight: 700; color: var(--muted); padding: 9px 14px; border-bottom: 1px solid var(--border); background: #f2f5f9; }
.codecard pre { margin: 0; padding: 13px 14px; background: var(--code-bg); color: var(--code-text); font: 12px/1.55 ui-monospace, Menlo, Consolas, monospace; overflow: auto; max-height: 420px; }
.codecard pre.scroll { max-height: 560px; }
.codecard .tiny { font-size: 11.5px; color: var(--muted); margin: 8px 12px; }
.tk-kw { color: #c792ea; }
.tk-str { color: #9ece6a; }
.tk-num { color: #f78c6c; }
.tk-com { color: #64748b; font-style: italic; }
.tk-fn { color: #82aaff; }
.tk-type { color: #e5c07b; }
.tk-tag { color: #82aaff; font-weight: 600; }
.tk-attr { color: #e5c07b; }
.tk-evt { color: #c792ea; }
.tk-expr { color: #f07178; }
.tk-key { color: #82aaff; }
.tk-punc { color: #8b9bb4; }
pre code.hl { display: block; }
pre code.hl .line { display: block; min-height: 1.55em; counter-increment: ln; }
pre code.hl .line::before { content: counter(ln); display: inline-block; width: 3ch; margin-right: 14px; text-align: right; color: #52607a; user-select: none; }
pre.patches { margin: 10px 0 0; padding: 14px 16px; background: var(--code-bg); color: var(--code-text); font: 12px/1.6 ui-monospace, Menlo, monospace; border-radius: 12px; overflow: auto; max-height: 380px; }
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
</style>
</head>
<body>
${header(opts.active === "home" ? "index.html" : opts.active + ".html")}
${opts.body}
${render("footer")}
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

const SAMPLE_RANDOM = `import type { Effect, Message, Plugin, PluginContext } from "@pavlus/client";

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
    name: "random", // effects route to plugins by this name
    handle(effect: RandomEffect, ctx: PluginContext) {
      const span = effect.max - effect.min + 1;
      const value = effect.min + Math.floor(Math.random() * span);
      // dirty work done — the answer re-enters the loop as a message
      ctx.dispatch({ id: effect.as, payload: value });
    },
  };
}`;

const SAMPLE_USAGE = `import { Component, createApp, type Message } from "@pavlus/client";
import { createStorePlugin, storeEffector as store } from "@pavlus/client/plugins/store";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { randomInt, randomPlugin } from "./random-plugin";

class Dice extends Component<{ dice: number }> {
  roll() {
    return [randomInt({ as: "rolled", min: 1, max: 6 })];
  }
  rolled(msg: Message, _state: { dice: number }) {
    return [store.set("dice", msg.payload)];
  }
}

createApp({
  app: new Dice(),
  plugins: [createStorePlugin({ dice: 0 }), randomPlugin(), new DomPlugin()],
  mount: "#app",
});`;

const SAMPLE_PERSIST = `// wrap a built-in: same name / handle / getState, plus persistence on every change
function persistedStore(initial: Record<string, unknown>) {
  const store = createStorePlugin(initial);
  return {
    ...store,
    onState(state: Record<string, unknown>) {
      localStorage.setItem("app-state", JSON.stringify(state));
    },
  };
}

const saved = JSON.parse(localStorage.getItem("app-state") ?? "null");
createApp({
  app: new App(),
  plugins: [persistedStore(saved ?? { theme: "dark" }), new DomPlugin()],
});`;

// the last line contains a template literal, so its backtick and \${ are escaped
const SAMPLE_TEST = `// no framework instance needed — a fake context is three functions
const received: Message[] = [];
const ctx: PluginContext = {
  dispatch: (m) => received.push(m),
  getState: () => ({ dice: 0 }),
  dispatchEffect: () => {},
};

randomPlugin().handle(randomInt({ as: "rolled", min: 1, max: 6 }), ctx);

const value = received[0].payload as number;
if (value < 1 || value > 6) throw new Error(\`out of range: \${value}\`);`;

/* ------------------------------------------------------------------ */

export function renderDocsPage(input: DocsInput, client: string): string {
  // examples
  const exampleSections = input.examples
    .map(({ c, svg }, idx) => {
      const id = c.ex.id;
      const stateJson = JSON.stringify(c.ex.state, null, 2);
      return `
<section class="example" id="${esc2(id)}">
  <div class="sec-head"><span class="part-badge">part I · example ${idx + 1}</span><h2>${esc2(c.ex.title)}</h2></div>
  <p class="intro">${c.ex.intro}</p>
  ${figure(svg)}
  <h3>The three views of one template</h3>
  <div class="grid2">
    <div class="stack">
      ${pre("1 · the pavlus template", c.ex.template, { lang: "pavlus" })}
      ${pre("2 · middle data — AST + dependencies", c.astListing)}
    </div>
    <div class="codecard"><div class="codecard-title">3 · target functions — the full module</div>
      <pre class="scroll"><code class="hl" style="${gutterStart(1)}">${codeLines(hlTs(c.code))}</code></pre>
      <p class="tiny">compiled by the real compiler from the template on the left — readable on purpose</p>
    </div>
  </div>
  <h3>The real run</h3>
  <div class="grid3">
    ${pre("state (the input)", stateJson)}
    ${pre("render(state) → vnodes", c.vnodesTree)}
    <div class="codecard"><div class="codecard-title">the browser gets this HTML</div>
      <pre><code>${esc2(c.html)}</code></pre>
      <p class="tiny">DOM plugin <code>build(vnodes)</code> — plain data becomes nodes; events stay data until a listener is attached</p>
    </div>
  </div>
  <h3>diff(prev, next) → patches, step by step</h3>
  ${stepsUi(id, c)}
</section>`;
    })
    .join("\n");

  // users demo patch tabs
  const groups = Object.fromEntries(
    input.examples.map(({ c }) => [
      c.ex.id,
      c.steps.map(({ label, json }) => ({ label, json })),
    ]),
  );
  groups["users-demo"] = input.users.patches;
  const usersPatchesBlock = '<div data-example="users-demo"></div>';

  const dataJson = JSON.stringify(groups).replace(/</g, "\\u003c");

  const body = `<div class="wrap">

<div class="layout">
<aside class="menu" id="menu">
  <div class="group">On this page</div>
  <a class="item" href="#learn">Frontend guide</a>
  <a class="item" href="#framework">Framework map</a>
  <a class="item" href="#migration">Upgrading to 3.0</a>
  <div class="group">Compiler labs</div>
  <a class="item" href="compiler/details/index.html">Compiler diagrams</a>
  <a class="item" href="compiler/text/index.html">ID vs position</a>
  <a class="item" href="compiler/lists/index.html">Keyed lists</a>
  <a class="item" href="compiler/keys/index.html">Nested rows</a>
  <div class="group"><a href="#part1">Template engine</a></div>
  <a class="item" href="#text">Variables</a>
  <a class="item" href="#attributes">Attributes</a>
  <a class="item" href="#events">Events</a>
  <a class="item" href="#if">Conditions</a>
  <a class="item" href="#for">List rendering</a>
  <a class="item" href="#components">Components and routing</a>
  <div class="group"><a href="#core">Core</a></div>
  <a class="item" href="#core">Message loop</a>
  <a class="item" href="#core-source">Source walkthrough</a>
  <a class="item" href="#core-counter">Counter example</a>
  <a class="item" href="#core-users">User list example</a>
  <a class="item" href="#purity">Purity</a>
  <a class="item" href="#glossary">Glossary</a>
  <div class="group"><a href="#plugins">Plugins</a></div>
  <a class="item" href="#plugin-dom">DOM</a>
  <a class="item" href="#plugin-http">HTTP</a>
  <a class="item" href="#plugin-store">Store</a>
  <a class="item" href="#plugin-logger">Logger</a>
  <a class="item" href="#plugin-time">Time</a>
  <a class="item" href="#plugin-ws">WebSockets</a>
  <a class="item" href="#plugin-custom">Custom plugins</a>
</aside>

<main class="content">

<section class="page-head">
  <span class="part-badge">Pavlus 3.0</span>
  <h1>Documentation</h1>
  <p>New to Pavlus? Start with a <a href="intro.html">single click</a>. Already building? Jump to the <a href="#framework">framework map</a> or <a href="devtools.html">debug a message</a>.</p>
  <h2 id="learn">Frontend guide</h2>
  <p>Start with one click, then build a reading list and see how the compiler and plugins update the page.</p>
  ${learningPath()}
  ${directory()}
  <section id="migration" class="migration">
    <span class="part-badge">Upgrading from 2.x</span>
    <h2>Child state in 3.0</h2>
    <p>A child’s <code>store.update()</code> now receives its own stored value. In a board with keyed cards, <code>card.7.rename</code> can edit the title of card 7. A board title or dirty flag belongs in a board handler.</p>
    ${pre("Card handler", 'store.update<CardState>((draft) => {\n  draft.title = "Saved";\n}, { onSuccess: "renamed" })', { lang: "ts" })}
    <p>A successful change sends <code>card.7.renamed</code> to the board. The card receives <code>renamed</code>. A no-op sends no reply. A handler at the root still receives the full root draft.</p>
    <p>Plugin work follows component lifetimes. Two keyed cards can each send an HTTP request named <code>save</code>. Removing one card cancels its request and drops late replies. Choose <code>latest</code>, <code>first</code>, <code>parallel</code> or <code>queue</code> for repeated requests within one scope.</p>
    <a href="composition/index.html">Step through a card save →</a>
  </section>
</section>

<section class="part" id="part1">
  <span class="part-badge">part I</span>
  <h2>Templates: from .pavlus to two pure functions</h2>
  <p>A template is an indented tree (pug/slim style). The Vite plugin compiles it on import:
  <code>parser.parse()</code> turns lines into an AST, <code>analyze.nodeDeps()</code> records which
  state roots every subtree reads, and <code>codegen.generate()</code> emits a readable module with
  <code>render</code> and <code>diff</code>. Because the compiler knows each node's dependencies,
  <code>diff</code> skips every subtree whose inputs did not change (<code>===</code> checks) —
  that is the whole trick, and each example below shows it on the real generated code.</p>
  ${figure(input.pipeline)}
</section>

${exampleSections}

<section class="example" id="components">
  <div class="sec-head"><span class="part-badge">part I · composition</span><h2>Components and routing</h2></div>
  <p class="intro">A template embeds another component with <code>+Name#instance(props)</code>:
  the props are expressions on the parent's state and become the child template's state;
  <code>...expr</code> spreads one. Events inside the child are prefixed with the instance
  name automatically — <code>@click=select(user.id)</code> in the <code>users</code> instance
  reaches the parent as <code>users.select</code>. One name ties the three layers together:
  <code>users</code> in the template, <code>users</code> in the parent's <code>children</code>,
  <code>users</code> in the state.</p>
  <p class="intro">A parent can handle <code>users.select</code> by name or use
  <code>"users.*"</code> for a group of messages, including <code>users.7.select</code>.
  A <code>Component</code> tries the exact method first, then the longest matching
  prefix, then <code>"*"</code>. The child still receives its local message.
  Function components can match IDs directly in application code.</p>
  <p class="intro">Pages that replace each other are routes, not embeds: the shell's template
  embeds the sidebar and leaves the page to <code>+outlet</code>, and a <code>routing</code> table says
  which page shows at which path. Each entry is a child like any other (its own state key, its own message
  prefix), plus the route in its state; the pages below it — the projects list, the two
  editors — load their data in <code>enter</code>; a store write answers <code>paint</code>.</p>
  <div class="grid2">
    ${pre(
      "the shell — applications/diagram-programming/app/app.pavlus",
      input.excerpts.outletShell.code,
      { lang: "pavlus", from: input.excerpts.outletShell.from },
    )}
      ${pre(
        "the routing table — applications/diagram-programming/app/app.ts",
        input.excerpts.routingDecl.code,
        { lang: "ts", from: input.excerpts.routingDecl.from },
      )}
  </div>
  <p class="intro">The embed can also be a <em>value in the state</em> (<code>+{expr}#instance</code>):
  the dashboard swaps its users list for a table at runtime, and <code>diff</code> compares the
  component by identity — a different value is <code>clear</code> + <code>insert</code>, the same
  value diffs only its props. This is also how routed pages work: the shell's <code>+outlet</code>
  renders whatever page the router selected.</p>
  ${pre(
    "embed by value — framework/client/src/compiler/__fixtures__/embed-dynamic.pavlus",
    input.excerpts.embedValue.code,
    { lang: "pavlus", from: input.excerpts.embedValue.from },
  )}
  <p class="intro"><strong>Slots</strong> — passing content <em>into</em> a child — are planned,
  not built yet: the roadmap has the parent handing the child its own <code>render</code> /
  <code>diff</code> closures, placed by a <code>slot</code> node in the child's template. Until
  then, composition is props down and messages up. See
  <a href="${REPO}/blob/main/framework/docs/child-views.md">framework/docs/child-views.md</a>.</p>
</section>

<section class="part" id="core">
  <span class="part-badge">part II · core</span>
  <h2>Core: an application that is a function</h2>
  <p class="intro">The compiler gives you pure views; the architecture makes the whole application pure.
  Your handlers never touch the DOM, the network, the clock or randomness: they get a message and the state,
  and return an array of effects — plain data. The core feeds effects to plugins in order; the store plugin
  replaces the state immutably and answers a write with the states around it — <code>{ prev, next }</code>,
  exactly what a view <code>diff</code> takes, so a handler paints by returning
  <code>DomPlugin.update(patches)</code>. When the state identity changes, every plugin gets
  <code>onState(next)</code>.
  Purity is a documented contract, not a runtime police: the framework simply gives you nowhere dirty to go.</p>

  <h3>The whole system</h3>
  ${figure(input.pureConcept, "Messages flow in (blue), effects flow out (violet), state flows green, DOM work amber, network cyan. The application island never talks to the browser directly — ever.")}

  <h3 id="core-live">The same system, alive</h3>
  <p class="intro">The walkthrough below is the same diagram as a story: press play (or step through with prev / next — the controls live under the diagram) and watch one admin session — open the start page, load the users, edit one row, remove another. The toy browser is drawn into the diagram itself: it stays in sync with every step, its store devtools count every commit, and the dots inside them mark the steps — green where the store commits, click any dot to jump — and the server under it flashes green each time the browser — and only the browser — talks to it.</p>
  ${flowvizStage(input.flowSvg)}

  <h3 id="core-source">From a message to its effects</h3>
  <p>The core runs one handler at a time. It keeps the child address with each effect while
  handing plain data to the plugin. After a state change, the core ends inactive scopes and
  notifies plugins through <code>onState</code>.</p>
  ${pre(
    "processMessage · framework/core/src/app.ts",
    input.excerpts.core.code,
    {
      lang: "ts",
      from: input.excerpts.core.from,
    },
  )}

  <h3 id="core-counter">Simple: one click, one tick</h3>
  <p>A counter. One real message — a click — produces one effect; the store replaces the state; the DOM plugin
  diffs and patches exactly one text node. The patch in the diagram is the real output of the compiled
  template's <code>diff</code>, run by this build.</p>
  ${figure(input.counter.svg)}
  <div class="grid2">
    ${pre("counter.pavlus", input.counter.template, { lang: "pavlus" })}
    ${pre("the whole app", input.counter.app, { lang: "ts" })}
  </div>
  <pre class="patches"><code>${hlTs(input.counter.patches.json)}</code></pre>

  <h3 id="core-users">Complex: from the init message to the browser</h3>
  <p>The users app starts with <code>mounted</code> — the first message, dispatched once the view is in the
  DOM. The handler returns a store effect and an HTTP effect; the http plugin fetches; the reply comes back as
  another message; two more store effects flip the branch, and the DOM plugin re-renders. Then a click closes
  the loop. Three ticks, no callbacks — just messages and data.</p>
  ${figure(input.users.svg)}
  <div class="grid2">
    ${pre("users.pavlus", input.users.template, { lang: "pavlus" })}
    ${pre("the whole app", input.users.app, { lang: "ts" })}
  </div>
  ${usersPatchesBlock}

  <h3 id="purity">The purity contract</h3>
  <ul class="pure-list">
    <li>Handlers are pure: no <code>Date.now()</code>, <code>Math.random()</code>, <code>fetch</code>, DOM, logs. Same message + same state ⇒ same effects.</li>
    <li>Effects and patches are plain data; plugins are the only interpreters.</li>
    <li>State is immutable (the store does it); <code>diff</code> trusts <code>===</code>.</li>
    <li>Keep component instances free of mutable fields — the same instance handles every message.</li>
    <li>Need the time? <code>time.now()</code>. Need random? A plugin. The app describes, plugins do.</li>
  </ul>

  <h3 id="glossary">Glossary</h3>
  <table class="t">
    <tr><th>Term</th><th>Meaning</th></tr>
    <tr><td><b>Message</b></td><td>Input of the app: <code>{ id, payload?, event? }</code>. Plain data.</td></tr>
    <tr><td><b>Effect</b></td><td>Output of the app: <code>{ plugin, type, … }</code>. A request for a plugin to act.</td></tr>
    <tr><td><b>Effector</b></td><td>A plugin's typed effect builder: <code>store.set(…)</code>, <code>http.request(…)</code>.</td></tr>
    <tr><td><b>Plugin</b></td><td>Owns side effects and its own state; turns the outside world into messages.</td></tr>
    <tr><td><b>Component</b></td><td>A function or class instance mapping <code>(message, state)</code> to effects; may have a <code>view</code>, <code>children</code>, <code>routing</code>.</td></tr>
    <tr><td><b>Handler</b></td><td>A component method that matches a message ID by name or wildcard.</td></tr>
    <tr><td><b>View</b></td><td>A compiled template: <code>{ render, diff, meta }</code>.</td></tr>
    <tr><td><b>VNode</b></td><td>What <code>render</code> returns: <code>el</code>, <code>text</code> or <code>marker</code> nodes with ids where patched.</td></tr>
    <tr><td><b>Patch</b></td><td>What <code>diff</code> returns: one of eight DOM operations as data.</td></tr>
    <tr><td><b>Marker</b></td><td>An empty comment node delimiting an <code>if</code>, <code>for</code> or embed block.</td></tr>
    <tr><td><b>Guard</b></td><td>The <code>prev.x !== next.x</code> check the compiler emits so unchanged subtrees cost nothing.</td></tr>
  </table>
</section>

<section class="part" id="plugins">
  <span class="part-badge">part III · plugins</span>
  <h2>Plugins: the interpreters of effect data</h2>
  <p class="intro">Every effect names its plugin, and the core routes it by that name — <code>byName.get(effect.plugin)</code>; an effect for an unknown plugin throws. The first plugin with <code>getState()</code> is the state source, plugin names must be unique, and <code>mount</code> needs a plugin named <code>dom</code>. The six built-ins cover DOM, state, network, logs, time and sockets — and writing your own is a small interface.</p>

  <h3 id="plugin-store">The store plugin: state as data</h3>
  <p>State lives in one plugin — the first one with <code>getState()</code>. Handlers never mutate it;
  they return <code>set</code> / <code>merge</code> / <code>remove</code> effects. Updates are pure functions
  with <strong>structural sharing</strong>: untouched branches keep their object identity, which is exactly
  what <code>diff</code>'s <code>===</code> checks need. Every change is recorded with its inverse
  (<code>restoreEffect</code>), so <code>undo</code> and time travel need no snapshots. No-op writes return
  the same state — and trigger no re-render.</p>
  <table class="t">
    <tr><th>Effect</th><th>What it does</th></tr>
    <tr><td><code>store.set(path, value)</code></td><td>Sets the value at <code>path</code>, creating missing parents.</td></tr>
    <tr><td><code>store.merge(path, obj)</code></td><td>Shallow-merges into the object at <code>path</code>.</td></tr>
    <tr><td><code>store.update(recipe, options?)</code></td><td>Edits a draft scoped to the current component. An optional path selects a deeper value.</td></tr>
    <tr><td><code>store.remove(path)</code></td><td>Removes the value; an array element is spliced out.</td></tr>
    <tr><td><code>store.undo(steps?)</code></td><td>Applies the recorded inverse of the last changes.</td></tr>
    <tr><td><code>store.restoreTo(ts)</code></td><td>Undoes everything recorded after <code>ts</code> (time travel).</td></tr>
  </table>
  ${pre(
    "the pure state transition — framework/client/src/plugins/store/mod.ts",
    input.excerpts.storeApply.code,
    {
      lang: "ts",
      from: input.excerpts.storeApply.from,
    },
  )}
  ${pre(
    "recording + undo — framework/client/src/plugins/store/mod.ts",
    input.excerpts.storeChange.code,
    {
      lang: "ts",
      from: input.excerpts.storeChange.from,
    },
  )}

  <h3 id="plugin-http">The http plugin: requests are effects, replies are messages</h3>
  <p>Each child can use the same local request <code>id</code>. For example, cards 7 and 8
  can both save with <code>id: "save"</code>. A second save on card 7 replaces only its
  own pending request. Removing card 7 cancels its requests and timers.</p>
  <p>Choose <code>concurrency</code> per ID. The default <code>latest</code> replaces pending work,
  <code>first</code> ignores repeats while busy, <code>parallel</code> lets every request run and
  <code>queue</code> runs them in order. Add <code>debounce: 300</code> to a search request to
  wait for a pause in typing. Completed requests send <code>onSuccess</code> or
  <code>onError</code>. Cancelled requests send neither.</p>
  ${pre(
    "the whole surface — framework/client/src/plugins/http/mod.ts",
    input.excerpts.httpType.code,
    {
      lang: "ts",
      from: input.excerpts.httpType.from,
    },
  )}
  ${pre(
    "fetch + reply — framework/client/src/plugins/http/mod.ts",
    input.excerpts.httpRun.code,
    {
      lang: "ts",
      from: input.excerpts.httpRun.from,
    },
  )}

  <h3 id="plugin-dom">The dom plugin: the only imperative code</h3>
  <p>Mounting renders the view into the container between two comment markers and registers every node id.
  Updates interpret the eight patch ops. Events are never inline functions: the template's
  <code>@click=remove(user.id)</code> is data (<code>{ id: "remove", payload: user.id }</code>); one stable
  listener per element and event type reads the <em>latest</em> message data and dispatches it — so re-binding
  is a map write, and <code>diff</code> can compare handlers by value.</p>
  <table class="t">
    <tr><th>Patch op</th><th>Meaning</th></tr>
    <tr><td><code>text</code></td><td>Replace a text node's content.</td></tr>
    <tr><td><code>attr</code> / <code>rmAttr</code></td><td>Set or remove an attribute (value/checked mirror properties too).</td></tr>
    <tr><td><code>handler</code></td><td>Rebind an event's message data.</td></tr>
    <tr><td><code>insert</code></td><td>Insert rendered vnodes before a node (new branch, new list item).</td></tr>
    <tr><td><code>clear</code></td><td>Empty the range between two markers (a branch switch).</td></tr>
    <tr><td><code>remove</code> / <code>move</code></td><td>Remove or reorder a sibling range (keyed list reconciliation).</td></tr>
  </table>
  ${pre(
    "listeners are data — framework/client/src/plugins/dom/mod.ts",
    input.excerpts.domHandler.code,
    {
      lang: "ts",
      from: input.excerpts.domHandler.from,
    },
  )}
  ${pre(
    "patches → DOM — framework/client/src/plugins/dom/mod.ts",
    input.excerpts.domApply.code,
    {
      lang: "ts",
      from: input.excerpts.domApply.from,
    },
  )}
  <p class="intro">Nothing repaints on its own. A store write that changed anything answers with the
  states around it, and the component that cares — usually through a handler named <code>paint</code> —
  diffs its own view and returns the patches as an <code>update</code> effect. A child embedded with
  <code>+Child#name</code> knows nothing of its surroundings: it returns patches with ids relative to
  itself, and every boundary it bubbles through scopes them — the node ids get the embed's segment in
  front, the event messages the instance name — so by the root they address the one mount.</p>
  ${pre(
    "a write answers its states — framework/client/src/plugins/store/mod.ts",
    input.excerpts.storeAnswer.code,
    {
      lang: "ts",
      from: input.excerpts.storeAnswer.from,
    },
  )}
  ${pre(
    "the shell paints itself — applications/diagram-programming/app/app.ts",
    input.excerpts.childPaint.code,
    {
      lang: "ts",
      from: input.excerpts.childPaint.from,
    },
  )}

  <h3 id="plugin-logger">The logger plugin: even logs are effects</h3>
  <p>A handler that needs to say something returns a <code>log.info(…)</code> effect — plain data,
  checked by the same tests as everything else. The logger plugin writes it to the console, or to
  any <code>sink</code>: the frontend tests collect the log lines of an app in an array instead of
  spying on <code>console</code>.</p>
  ${pre(
    "the log effect — framework/client/src/plugins/logger/mod.ts",
    input.excerpts.loggerType.code,
    { lang: "ts", from: input.excerpts.loggerType.from },
  )}
  ${pre(
    "the whole plugin — framework/client/src/plugins/logger/mod.ts",
    input.excerpts.loggerPlugin.code,
    { lang: "ts", from: input.excerpts.loggerPlugin.from },
  )}

  <h3 id="plugin-time">The time plugin: the clock is a plugin too</h3>
  <p><code>time.now()</code> replies with the current time as a message; <code>setTimeout</code> and
  <code>setInterval</code> are effects keyed by id — starting a timer with a running id replaces it,
  <code>cancel</code> / <code>cancelAll</code> stop them. The clock itself is injectable
  (<code>now</code>, <code>setTimeout</code>, …), so the same pure handlers run deterministically
  in tests. No <code>Date.now()</code> in application code — that is the purity contract, kept
  honest by giving time an address.</p>
  ${pre(
    "the time effects — framework/client/src/plugins/time/mod.ts",
    input.excerpts.timeType.code,
    { lang: "ts", from: input.excerpts.timeType.from },
  )}

  <h3 id="plugin-ws">The ws plugin: WebSockets as messages</h3>
  <p>A connection is identified by id: <code>ws.connect({ id, url, onOpen, onMessage, onClose })</code>
  opens it, and every frame arrives as a message — JSON frames parsed, plain text as strings.
  <code>ws.send</code> is an effect like any other, <code>ws.close</code> closes; connecting again
  with the same id in the same scope replaces the old socket.</p>
  <p>A child can return <code>ws.subscribe({ topic: "messages", onMessage: "received" })</code>
  to listen on the shared <code>live</code> socket. The server receives a subscribe frame
  for the first listener and an unsubscribe frame when the last one leaves. Incoming
  <code>{ topic, payload }</code> frames reach each active child at its own address.</p>
  ${pre(
    "the ws effects — framework/client/src/plugins/ws/mod.ts",
    input.excerpts.wsType.code,
    { lang: "ts", from: input.excerpts.wsType.from },
  )}
  ${pre(
    "frames become messages — framework/client/src/plugins/ws/mod.ts",
    input.excerpts.wsFrames.code,
    { lang: "ts", from: input.excerpts.wsFrames.from },
  )}

  <h3 id="plugin-custom">Your own plugin</h3>
  <p class="intro">A plugin is one object: a <code>name</code> and <code>handle(effect, ctx)</code> — with optional <code>init</code>, <code>onState</code> and <code>dispose</code> if you need them. Everything inside a plugin is allowed to be dirty; that is the plugin's whole job. The two types involved:</p>
  <div class="grid2">
    ${pre(
      "Plugin — framework/client/src/core/types.ts",
      input.excerpts.pluginType.code,
      { lang: "ts", from: input.excerpts.pluginType.from },
    )}
    ${pre(
      "PluginContext — framework/client/src/core/types.ts",
      input.excerpts.pluginCtx.code,
      { lang: "ts", from: input.excerpts.pluginCtx.from },
    )}
  </div>
  <p class="intro">The rules the core enforces (from <code>framework/client/src/core/mod.ts</code>): effects route to plugins <strong>by name</strong> — an effect whose <code>plugin</code> matches nothing throws <code>pavlus: no plugin "…"</code>; duplicate plugin names throw at <code>createApp()</code>; the <strong>first</strong> plugin with <code>getState()</code> is the state source (that is the store's seat); <code>mount</code> requires a plugin named <code>dom</code>; and <code>ctx.dispatch()</code> feeds a message back into the loop while <code>ctx.dispatchEffect()</code> applies an effect directly (for devtools and tests).</p>
  ${pre(
    "a minimal custom plugin — sample code, not sliced from the repo",
    SAMPLE_RANDOM,
    { lang: "ts" },
  )}
  <p class="intro">Handlers return its effects like any built-in's, and the plugin answers with a message — the loop stays the loop:</p>
  ${pre("using it — sample code", SAMPLE_USAGE, { lang: "ts" })}
  <p class="intro">Or <strong>wrap a built-in</strong> instead of writing one from scratch: spread it and add hooks — here is the store plugin plus persistence:</p>
  ${pre("customizing the store plugin — sample code", SAMPLE_PERSIST, {
    lang: "ts",
  })}
  <p class="intro">Testing needs no framework instance either: a fake context is three functions, and a plugin is just an object with <code>handle</code>:</p>
  ${pre("a test with a fake context — sample code", SAMPLE_TEST, {
    lang: "ts",
  })}
  <p class="intro"><strong>Checklist for a new plugin:</strong> pick a unique <code>name</code> (it is the routing key); type your effects as <code>MyEffect = Effect &amp; { plugin: "…", type: … }</code>; export an effector helper per effect type (like <code>store.set</code>); do the dirty work in <code>handle</code> and answer with <code>ctx.dispatch()</code>; use <code>onState</code> to react to state changes and <code>dispose</code> to clean up. Register it in the <code>plugins</code> array of <code>createApp()</code> — order matters only for who owns the state.</p>
</section>

</main>
</div>

</div>`;

  const flowStepsJson = JSON.stringify(input.flowSteps).replace(
    /</g,
    "\\u003c",
  );

  return chrome({
    title: "Pavlus — documentation",
    description:
      "pavlus documentation: the template engine, the core message loop, and every plugin — generated from the real compiler output.",
    active: "docs",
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

  const body = `<div class="wrap">

<style>
  .lessons-intro { margin-bottom:40px }
  .review-quote { margin:40px 0 0; padding-left:clamp(16px, 3vw, 32px); border-left:4px solid var(--accent) }
  .review-quote blockquote { margin:0; max-width:68ch; font-size:clamp(19px, 2vw, 24px); line-height:1.45; letter-spacing:-0.015em; text-wrap:balance }
  .review-quote figcaption { display:flex; flex-wrap:wrap; gap:4px 18px; padding:12px 0 0; font-size:14px }
</style>
${render("hero", { image: "data:image/svg+xml;base64," + input.overview })}
<section class="lessons-intro">
  <h2>Frontend guide</h2>
  ${learningPath()}
</section>
<section class="demo">
  <h2 id="flow-demo">Interactive application demo</h2>
  ${flowvizStage(input.flowSvg)}

  <p class="tiny">Play the session or choose a dot in the browser diagram. Green dots mark store writes. Watch the server light up when the browser sends a request.</p>

  <div class="cta-row">
    <a class="cta primary" href="docs.html">Read the docs</a>
    <a class="cta" href="about.html">About the concept</a>
    <a class="cta" href="devtools.html">Get DevTools</a>
  </div>
</section>

${render("principles", {
  diagram: `DOM event / HTTP reply / timer / WS frame
        │  plugins turn the outside world into messages
        ▼
  core:  app(message, state) → effects[]      ← pure, deterministic
        │  effects are plain data
        ▼
  plugins: dom · store · http · ws · time · logger · router · yours`,
})}


</div>`;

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
      "{ id, payload?, event? }",
      "A click, HTTP reply or timer tick expressed as input to the application.",
    ],
    [
      "Effect",
      "{ plugin, type, … }",
      "A description of the work a plugin should perform.",
    ],
    [
      "Handler",
      "app(message, state)",
      "A function that decides which effects to return for this message.",
    ],
    [
      "Plugin",
      "{ name, handle, … }",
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
