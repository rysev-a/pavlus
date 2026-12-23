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
import { devtoolsExamples } from "./devtools.ts";
import { listing } from "./highlight.ts";
import { usersPipeline } from "./compiler-figure.ts";
import { backendGuide, quickStart } from "./guide.ts";
import { catalogPage, developmentPage } from "./development.ts";
import { dragDropPage } from "./drag-drop.ts";
import { performancePage } from "./performance.ts";
import { buildLabs } from "./labs.ts";
import { learningPages } from "./learn.ts";
import { callCount, renderDataFlow } from "./module-map.ts";
import {
  asset,
  chromeWebStoreUrl,
  render,
  version,
  installSiteClient,
} from "./components.ts";
import {
  chrome,
  renderAboutPage,
  renderDocsPage,
  renderStartPage,
} from "./page.ts";
import { compileAll, patchJson, patchOneLine } from "./run.ts";
import { rustPage } from "./rust.ts";
import { orbitGuidePage } from "./orbit-guide.ts";
import { orbitPage } from "./orbit.ts";
import { workshopPage } from "./workshop.ts";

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
function excerpt(
  path: string,
  start: string,
  until: string,
  includeEnd = false,
  base = rel,
) {
  const lines = readFileSync(base(path), "utf8").split("\n");
  const from = lines.findIndex((line) => line.includes(start));
  const end = lines.findIndex(
    (line, i) =>
      i > from && (includeEnd ? line === until : line.includes(until)),
  );
  if (from < 0 || end < 0)
    throw new Error(`Missing excerpt in ${path} between ${start} and ${until}`);
  return {
    code: lines
      .slice(from, includeEnd ? end + 1 : end)
      .join("\n")
      .trimEnd(),
    from: from + 1,
  };
}

const excerpts = {
  core: excerpt(
    "../../core/src/engine.ts",
    "protected handleMessage(",
    "/** Explicit host operation",
  ),
  storeApply: excerpt(
    "plugins/store/mod.ts",
    "const update = (",
    "  };",
    true,
  ),
  storeChange: excerpt(
    "plugins/store/mod.ts",
    "const change = (effect:",
    "const update = (",
  ),
  storeAnswer: excerpt("plugins/store/mod.ts", 'case "set":', 'case "undo":'),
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
    "private childLife(",
  ),
  domApply: excerpt(
    "plugins/dom/mod.ts",
    "private apply(patches:",
    'case "clear"',
  ),
  loggerType: excerpt(
    "plugins/logger/mod.ts",
    "export type LogLevel",
    "export interface LoggerOptions",
  ),
  loggerPlugin: excerpt(
    "plugins/logger/mod.ts",
    "export function createLoggerPlugin",
    "}",
    true,
  ),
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
  routingDecl: excerpt("app.ts", "routing: Routing<AppState>", "  };", true, appRel),
  childPaint: { code: sliceApp("app.ts", 234, 238), from: 234 },
  pluginDispatch: excerpt(
    "../../core/src/types.ts",
    "export type Dispatch =",
    "/** What every effect",
  ),
  pluginType: excerpt(
    "../../core/src/types.ts",
    "export interface Plugin<E",
    "}",
    true,
  ),
};

/* ---- write outputs */
installSiteClient((await bundle("frontend/site.ts")).scripts);

const backendSource = (file: string) =>
  readFileSync(
    join(root, "applications/flow-example/backend", file + ".ts"),
    "utf8",
  ).trim();
const reference = await bundle("frontend/docs.ts");
const docsHtml = renderDocsPage(
  {
    server: {
      routes: backendSource("routes"),
      handler: backendSource("projects"),
    },
    pipeline: usersPipeline(),
    examples: compiled,
    pureConcept,
    flowSvg: pureFlow,
    flowSteps: FLOW_STEPS,
    counter: {
      svg: counterSvg,
      patches: {
        label: "one click",
        json: patchJson(counterPatches),
      },
      template: counterTemplate,
      app: counterApp,
    },
    users: {
      svg: usersSvg,
      patches: [
        {
          label: "mounted: boot → loading",
          json: patchJson(usersView.diff(bootState, loadingState)),
        },
        {
          label: "loaded: loading → ready",
          json: patchJson(usersView.diff(loadingState, readyState)),
        },
        {
          label: "click: remove Clara",
          json: patchJson(usersView.diff(readyState, afterRemoveState)),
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
    callCount,
    overview: readFileSync(join(diagramsDir, "data-flow.svg")).toString(
      "base64",
    ),
    flowSvg: pureFlow,
    flowSteps: FLOW_STEPS,
  },
  (await bundle("frontend/reference.ts")).scripts,
);
const debugPanel = join(root, "framework/debug-panel");
const releaseUrl = `https://github.com/rysev-a/pavlus/releases/download/release/${version}`;
const debugReadme = readFileSync(join(debugPanel, "README.md"), "utf8");
const { data: debugTours, ...examples } = devtoolsExamples(debugReadme);
const setup = debugReadme.match(
  /import \{ createApp \} from "@pavlus\/client";\nimport \{ createPavlusDebug \}[\s\S]*?(?=\n```)/,
)?.[0];
if (!setup) throw Error("Missing DevTools integration example");
writeFileSync(
  join(siteDir, "devtools.html"),
  chrome({
    title: "Pavlus DevTools · Chrome and Firefox",
    description:
      "Debug a counter, trace two racing saves, inspect state writes and follow a full-stack Orbit action to PostgreSQL and back.",
    active: "devtools",
    css: asset("devtools.css"),
    scripts:
      `<script type="application/json" id="debug-tours">${debugTours}</script>` +
      (await bundle("frontend/extension-check.ts")).scripts,
    body: render("devtools", {
      ...examples,
      setup: listing("main.ts", setup),
      debugCommand: listing(
        "Terminal",
        "npm run debug --prefix applications/orbit",
      ),
      extensionVersion: JSON.parse(
        readFileSync(join(debugPanel, "extension/manifest.json"), "utf8"),
      ).version,
      chromeStoreUrl: chromeWebStoreUrl(process.env.PAVLUS_CHROME_EXTENSION_ID),
      chromeZip: releaseUrl + "/pavlus-devtools-chrome.zip",
      firefoxZip: releaseUrl + "/pavlus-devtools-firefox.zip",
    }),
  }),
);
writeFileSync(
  join(siteDir, "devtools", "panel.js"),
  (await bundle("frontend/panel-preview.ts")).js,
);
for (const file of ["panel.html", "panel.css"])
  copyFileSync(
    join(debugPanel, "extension", file),
    join(siteDir, "devtools", file),
  );

writeFileSync(join(siteDir, "guides.html"), await quickStart());
writeFileSync(join(siteDir, "backend.html"), backendGuide());
writeFileSync(join(siteDir, "drag-drop.html"), await dragDropPage());
writeFileSync(join(siteDir, "performance.html"), await performancePage());
await buildLabs(siteDir);
const learn = await learningPages();
writeFileSync(join(siteDir, "intro.html"), learn.intro);
writeFileSync(join(siteDir, "catalog.html"), await catalogPage("catalog"));
writeFileSync(join(siteDir, "admin-demo.html"), await catalogPage("plain"));
writeFileSync(join(siteDir, "shop-demo.html"), await catalogPage("shop"));
writeFileSync(join(siteDir, "directory-demo.html"), await catalogPage("directory"));
writeFileSync(join(siteDir, "development.html"), await developmentPage());
writeFileSync(join(siteDir, "guide.html"), learn.guide);
writeFileSync(join(siteDir, "routing.html"), learn.routing);
writeFileSync(join(siteDir, "rust.html"), await rustPage());
writeFileSync(join(siteDir, "orbit-guide.html"), await orbitGuidePage());
writeFileSync(join(siteDir, "orbit.html"), await orbitPage());
writeFileSync(join(siteDir, "workshop.html"), await workshopPage());
writeFileSync(
  join(siteDir, "modules.html"),
  renderDataFlow(root, (await bundle("frontend/data-flow.js")).scripts),
);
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
