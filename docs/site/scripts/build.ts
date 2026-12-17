/**
 * Builds the pavlus site and its SVG diagrams.
 *
 * - compiles every example in examples.ts with the REAL compiler
 * - runs the real render/diff for every example step (and for the two demo
 *   apps of part II), so all data shown is genuine framework output
 * - generates the SVG diagrams (docs/diagrams/*.svg) and inlines them into
 *   the pages under docs/site. The intro and guide bundle a real client app.
 *
 * Run: npm run docs:build   (or: node docs/site/scripts/build.ts)
 */

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileToView } from "../../../framework/client/src/compiler/mod.ts";
import { bundle } from "./bundle.ts";
import {
  afterRemoveState,
  bootState,
  counterApp,
  counterTemplate,
  loadingState,
  readyState,
  usersApp,
  usersTemplate,
} from "./demos.ts";
import {
  compilePipelineSvg,
  counterScenarioSvg,
  FLOW_STEPS,
  pureConceptFlowSvg,
  pureConceptSvg,
  templatePipelineSvg,
  usersScenarioSvg,
} from "./diagrams.ts";
import { frontendGuide } from "./guide.ts";
import { buildLabs } from "./labs.ts";
import { learningPages } from "./learn.ts";
import { renderDataFlow } from "./module-map.ts";
import { asset, chromeWebStoreUrl, render } from "./components.ts";
import {
  chrome,
  renderAboutPage,
  renderDocsPage,
  renderStartPage,
} from "./page.ts";
import { compileAll, patchOneLine } from "./run.ts";
import { rustPage } from "./rust.ts";

// this file lives in docs/site/scripts; the generated pages go to docs/site
const here = dirname(fileURLToPath(import.meta.url));
const siteDir = join(here, "..");
const root = join(here, "..", "..", "..");
const diagramsDir = join(root, "docs", "diagrams");
mkdirSync(diagramsDir, { recursive: true });

/* ---- part I: compile and run every example */

const compiled = compileAll();
for (const c of compiled) {
  const total = c.steps.reduce((n, s) => n + s.patches.length, 0);
  console.log(
    `example ${c.ex.id.padEnd(10)} render: ${c.vnodes.length} top nodes · diff: ${total} patches over ${c.steps.length} step(s)`,
  );
}

/* ---- part II: the two demo apps — real patches for the scenarios */

const counterView = compileToView(counterTemplate);
const counterPatches = counterView.diff({ count: 0 }, { count: 1 });
const counterPatchLines = counterPatches.map(patchOneLine);

const usersView = compileToView(usersTemplate);
const usersLoading = usersView.diff(bootState, loadingState).map(patchOneLine);
const usersReady = usersView.diff(loadingState, readyState).map(patchOneLine);
const usersRemove = usersView
  .diff(readyState, afterRemoveState)
  .map(patchOneLine);

console.log(
  `demo counter: ${counterPatches.length} patches · demo users: ${usersLoading.length}+${usersReady.length}+${usersRemove.length} patches`,
);

/* ---- diagrams */

const pipeline = compilePipelineSvg();
const exampleSvgs = compiled.map((c) => ({
  c,
  svg: templatePipelineSvg(c).toString(),
}));
const pureConcept = pureConceptSvg().toString();
const pureFlow = pureConceptFlowSvg();
const counterSvg = counterScenarioSvg(counterPatchLines.join("\n")).toString();
const usersSvg = usersScenarioSvg(
  usersLoading,
  usersReady,
  usersRemove,
).toString();

/* ---- source excerpts (always in sync with the code) */

const rel = (p: string) => join(root, "framework", "client", "src", p);
const appRel = (p: string) =>
  join(root, "applications", "diagram-programming", "app", p);
const sliceIn =
  (base: (p: string) => string) =>
  (p: string, from: number, to: number): string =>
    readFileSync(base(p), "utf8")
      .split("\n")
      .slice(from - 1, to)
      .join("\n");
const slice = sliceIn(rel);
const sliceApp = sliceIn(appRel);

// Source ranges follow their declarations as the runtime changes.
function excerpt(path: string, start: string, until: string) {
  const lines = readFileSync(rel(path), "utf8").split("\n");
  const from = lines.findIndex((line) => line.includes(start));
  const end = lines.findIndex((line, i) => i > from && line.includes(until));
  if (from < 0 || end < 0)
    throw new Error(`Missing excerpt in ${path} between ${start} and ${until}`);
  return { code: lines.slice(from, end).join("\n").trimEnd(), from: from + 1 };
}

const excerpts = {
  core: excerpt(
    "../../core/src/app.ts",
    "function processMessage(",
    "function drain(",
  ),
  storeApply: { code: slice("plugins/store/mod.ts", 124, 140), from: 124 },
  storeChange: { code: slice("plugins/store/mod.ts", 193, 206), from: 193 },
  storeAnswer: { code: slice("plugins/store/mod.ts", 221, 233), from: 221 },
  httpType: excerpt(
    "plugins/http/mod.ts",
    "export type Concurrency",
    "export interface HttpPluginOptions",
  ),
  httpRun: excerpt(
    "plugins/http/mod.ts",
    "async function request(",
    "if (effect.debounce)",
  ),
  domHandler: excerpt(
    "plugins/dom/mod.ts",
    "private setHandler(",
    "private register(",
  ),
  domApply: excerpt(
    "plugins/dom/mod.ts",
    "private apply(patches:",
    'case "clear"',
  ),
  loggerType: { code: slice("plugins/logger/mod.ts", 3, 11), from: 3 },
  loggerPlugin: { code: slice("plugins/logger/mod.ts", 18, 31), from: 18 },
  timeType: excerpt(
    "plugins/time/mod.ts",
    "export type TimeEffect",
    "export interface TimePluginOptions",
  ),
  wsType: excerpt("plugins/ws/mod.ts", "export type WsEffect", "The subset of"),
  wsFrames: excerpt(
    "plugins/ws/mod.ts",
    "socket.onmessage = (ev)",
    "socket.onclose = (ev)",
  ),
  outletShell: { code: sliceApp("app.pavlus", 33, 36), from: 33 },
  embedValue: {
    code: slice("compiler/__fixtures__/embed-dynamic.pavlus", 1, 5),
    from: 1,
  },
  routingDecl: { code: sliceApp("app.ts", 240, 248), from: 240 },
  childPaint: { code: sliceApp("app.ts", 234, 238), from: 234 },
  pluginCtx: { code: slice("core/types.ts", 24, 35), from: 24 },
  pluginType: { code: slice("core/types.ts", 47, 54), from: 47 },
};

/* ---- write outputs */

const reference = await bundle("frontend/reference.ts");
const docsHtml = renderDocsPage(
  {
    pipeline: pipeline.toString(),
    examples: exampleSvgs,
    pureConcept,
    flowSvg: pureFlow,
    flowSteps: FLOW_STEPS,
    counter: {
      svg: counterSvg,
      patches: {
        label: "one click",
        json: JSON.stringify(counterPatches, null, 2),
      },
      template: counterTemplate,
      app: counterApp,
    },
    users: {
      svg: usersSvg,
      patches: [
        {
          label: "mounted: boot → loading",
          json: JSON.stringify(
            usersView.diff(bootState, loadingState),
            null,
            2,
          ),
        },
        {
          label: "loaded: loading → ready",
          json: JSON.stringify(
            usersView.diff(loadingState, readyState),
            null,
            2,
          ),
        },
        {
          label: "click: remove Clara",
          json: JSON.stringify(
            usersView.diff(readyState, afterRemoveState),
            null,
            2,
          ),
        },
      ],
      template: usersTemplate,
      app: usersApp,
    },
    excerpts,
  },
  reference.scripts,
);

const startHtml = renderStartPage(
  {
    overview: readFileSync(join(diagramsDir, "data-flow.svg")).toString(
      "base64",
    ),
    flowSvg: pureFlow,
    flowSteps: FLOW_STEPS,
  },
  reference.scripts,
);
const backendSource = (file: string) =>
  readFileSync(
    join(root, "applications/flow-example/backend", file + ".ts"),
    "utf8",
  ).trim();
writeFileSync(
  join(siteDir, "server.html"),
  chrome({
    title: "Node.js server · Pavlus",
    description: "Route a request, query PostgreSQL and reply with JSON.",
    active: "server",
    body: render("server", {
      routes: backendSource("routes"),
      handler: backendSource("projects"),
      run: "npm ci\nnpm run dev -w flow-example",
    }),
  }),
);
const debugPanel = join(root, "framework/debug-panel");
const { version } = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
);
const releaseUrl = `https://github.com/rysev-a/pavlus/releases/download/release/${version}`;
const setup = readFileSync(join(debugPanel, "README.md"), "utf8").match(
  /import \{ createApp \} from "@pavlus\/client";\nimport \{ createPavlusDebug \}[\s\S]*?(?=\n```)/,
)?.[0];
if (!setup) throw Error("Missing DevTools integration example");
writeFileSync(
  join(siteDir, "devtools.html"),
  chrome({
    title: "Pavlus DevTools · Chrome and Firefox",
    description:
      "Explore a sample trace, download the browser extensions and connect a Pavlus application.",
    active: "devtools",
    css: asset("devtools.css"),
    scripts: (await bundle("frontend/extension-check.ts")).scripts,
    body: render("devtools", {
      setup,
      chromeStoreUrl: chromeWebStoreUrl(process.env.PAVLUS_CHROME_EXTENSION_ID),
      chromeZip: releaseUrl + "/pavlus-devtools-chrome.zip",
      firefoxZip: releaseUrl + "/pavlus-devtools-firefox.zip",
    }),
  }),
);
for (const file of ["panel.html", "panel.css", "panel.js"])
  copyFileSync(
    join(debugPanel, "extension", file),
    join(siteDir, "devtools", file),
  );

writeFileSync(join(siteDir, "frontend.html"), frontendGuide());
await buildLabs(siteDir);
const learn = await learningPages();
writeFileSync(join(siteDir, "intro.html"), learn.intro);
writeFileSync(join(siteDir, "guide.html"), learn.guide);
writeFileSync(join(siteDir, "routing.html"), learn.routing);
writeFileSync(join(siteDir, "rust.html"), await rustPage());
writeFileSync(join(siteDir, "modules.html"), renderDataFlow(root));
const aboutHtml = renderAboutPage();

const outIndex = join(siteDir, "index.html");
writeFileSync(outIndex, startHtml);
console.log(`wrote ${outIndex} (${(startHtml.length / 1024).toFixed(0)} KB)`);

const outDocs = join(siteDir, "docs.html");
writeFileSync(outDocs, docsHtml);
console.log(`wrote ${outDocs} (${(docsHtml.length / 1024).toFixed(0)} KB)`);

const outAbout = join(siteDir, "about.html");
writeFileSync(outAbout, aboutHtml);
console.log(`wrote ${outAbout} (${(aboutHtml.length / 1024).toFixed(0)} KB)`);

const written: [string, string][] = [
  ["pipeline.svg", pipeline.toString()],
  ...compiled.map((c, i): [string, string] => [
    `ex-${c.ex.id}.svg`,
    exampleSvgs[i].svg,
  ]),
  ["pure-concept.svg", pureConcept],
  ["pure-concept-flow.svg", pureFlow],
  ["tick-counter.svg", counterSvg],
  ["tick-users.svg", usersSvg],
];
for (const [name, content] of written) {
  const p = join(diagramsDir, name);
  writeFileSync(p, content);
  console.log(`wrote ${p} (${(content.length / 1024).toFixed(1)} KB)`);
}

/* ---- sanity: the SVGs we emit must be well-formed */

function checkXml(name: string, s: string): void {
  const stack: string[] = [];
  const re =
    /<\/?([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)\/?>|<!--[\s\S]*?-->/g;
  let m: RegExpExecArray | null;
  let last = 0;
  while ((m = re.exec(s))) {
    const between = s.slice(last, m.index);
    if (between.includes("<"))
      throw new Error(
        `${name}: unexpected markup between tags near ${m.index}`,
      );
    last = re.lastIndex;
    if (!m[0].startsWith("<")) continue; // comment
    const tag = m[1];
    if (m[0].startsWith("</")) {
      const top = stack.pop();
      if (top !== tag)
        throw new Error(`${name}: </${tag}> closes <${top ?? "nothing"}>`);
    } else if (!m[0].endsWith("/>")) {
      stack.push(tag);
    }
  }
  if (stack.length) throw new Error(`${name}: unclosed <${stack.join(",")}>`);
}
for (const [name, content] of written) checkXml(name, content);
console.log("svg well-formedness: ok");
