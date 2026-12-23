import { renderToString } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { initial } from "../examples/development/counter.ts";
import { startup } from "../examples/development/startup.ts";
import { checkInLab, initialOrder } from "../frontend/check-in-lab.ts";
import { counterTrace } from "../frontend/counter-trace.ts";
import { courseView, initialCourse } from "../frontend/engine-course.ts";
import { engineWalk } from "../frontend/engine-walk.ts";
import { lifetimeLab } from "../frontend/lifetime-lab.ts";
import { bundle } from "./bundle.ts";
import { asset, fragment, render } from "./components.ts";
import { chrome, pre } from "./page.ts";

import { read, example, code, excerpt } from "./development.ts";

const core = (file: string) => read("../../../framework/core/examples/" + file);
function checkInExamples() {
  return {
    plainCount: code(
      "door.js",
      `const total = document.querySelector("#total");
document.querySelector("#admit").addEventListener("click", () => {
  total.textContent = Number(total.textContent) + 1;
});`,
    ),
    jqueryCount: code(
      "door.js · jQuery",
      `let count = 4;
function showCount() {
  $(".total").text(count + " guests");
}
function admit() {
  count += 1;
  showCount();
}
$("#guest-list").on("click", ".admit", admit);
showCount();`,
    ),
    boundLabels: fragment(
      pre(
        "door.html · Knockout",
        `<span data-bind="text: count"></span> guests
<button data-bind="click: admit">+1</button>
<ul id="guests"></ul>
<button data-bind="click: admit">+1</button>
<span data-bind="text: count"></span> guests`,
      ),
    ),
    observableCount: code(
      "door.js · Knockout",
      `const count = ko.observable(4);
function admit() {
  count(count() + 1);
}
ko.applyBindings({ count, admit });`,
    ),
    loadShow: code(
      "shows.js",
      `const heading = document.querySelector("h1");
const total = document.querySelector("#total");

async function openShow(show) {
  heading.textContent = show;
  total.textContent = "…";
  const response = await fetch("/shows/" + show);
  const { count } = await response.json();
  total.textContent = count;
}`,
    ),
    checkIn: code("check-in.js", example("check-in.js")),
  };
}

// Both chapters follow the implementation. A renamed method fails the build
// instead of silently pointing readers at a different piece of code.
function lifetimeSources() {
  const snippets = (path: string) => {
    const source = read("../../../" + path);
    return (start: string, end?: string) => excerpt(path, source, start, end);
  };
  const plugin = snippets("framework/core/src/plugins.ts");
  const scope = snippets("framework/debug-panel/engine/scope.ts");
  const engine = snippets("framework/core/src/engine.ts");
  const host = snippets("framework/debug-panel/engine/host.ts");
  const scopesTest = snippets("framework/client/src/component/scopes.test.ts");
  const board = example("automatic-scope.ts");
  return {
    outputs: code("outputs.js", example("outputs.js")),
    register: plugin("export class Plugins", "  init(_name:"),
    provider: plugin("  inject(message:", "  // Only release"),
    engineSetup: engine("  constructor(", "  dispatch ="),
    started: startup(false).calls,
    failed: startup(true).calls,
    startupExample: code("startup.ts", example("startup.ts")),
    initialize: plugin("  private initialize(", "  start(init"),
    startPlugins: plugin("  start(init", "  use(name:"),
    usePlugin: plugin("  use(name:", "  private rollback("),
    registration: plugin("  init(_name:", "  inject(message:"),
    boundary: scope("export interface Boundary", "const owner ="),
    ownerKey: scope("const owner =", "// Scope information"),
    evaluation: scope("export function evaluate(", "export function ownership"),
    attachOwner: scope("export function scopeEffect", "/** Report actual"),
    stripOwner: scope(
      "export function ownership",
      "export function createScopes",
    ),
    visit: scope("export interface Evaluation", "export function scopeEffect"),
    handled: scope("export function markHandled", "export function evaluate"),
    labExample: code("lifetimes.ts", example("lifetimes.ts")),
    acquire: scope("  function acquire(", "  function check("),
    reply: host("  protected reply(", "  releaseScope ="),
    lifetime: scope("type Lifetime ="),
    board: excerpt(
      "automatic-scope.ts",
      board,
      "import ",
      "export function startBoard",
    ),
    delay: excerpt("automatic-scope.ts", board, "export function startBoard"),
    timerRun: excerpt(
      "run-lifetimes.ts",
      example("run-lifetimes.ts"),
      "const app =",
    ),
    checkOwner: scope("  function check(", "  function unchanged("),
    sync: scope("  let previousState:", "  return {\n    get size()"),
    groups: scope("export function createScopes", "  function release("),
    reconcile: scope("  function unchanged(", "  function releaseScope("),
    largeTest: scopesTest('test("an unrelated immutable write skips'),
    release: scope("  function release(", "  function acquire("),
    prefix: scope("  function releaseScope(", "  // Scope lifetimes"),
    scopeRollback: scope("  return {\n    get size()", "// A timer or HTTP"),
    pluginRollback: plugin("  private rollback("),
    lifetimeCommand: fragment(
      pre("Terminal", "node docs/site/examples/development/run-lifetimes.ts"),
    ),
  };
}

// Keep the later Core lessons testable while the application tutorial grows.
export async function coreLessonsPage() {
  const sketch = core("00-engine.js");
  const replies = core("02-replies.ts");
  const enginePath = "framework/core/src/engine.ts";
  const engine = read("../../../" + enginePath);
  const test = example("counter.test.ts");
  const cards = example("cards.ts");
  const helpers = example("state-view.ts");
  const report = example("report.ts");
  const counter = example("counter.pavlus");
  const run = example("run.mjs");
  const { scripts } = await bundle("frontend/core-lessons.ts");
  const checkIn = renderToString(
    compileToView(asset("check-in-lab.pavlus")),
    checkInLab(initialOrder),
  );
  const course = renderToString(
    compileToView(asset("engine-course.pavlus")),
    courseView()(initialCourse),
  );
  const walkthrough = renderToString(
    compileToView(asset("engine-walk.pavlus")),
    engineWalk(sketch)({ step: 0 }),
  );
  const lab = renderToString(
    compileToView(asset("lifetime-lab.pavlus")),
    lifetimeLab()({ selected: 1 }),
  );
  return chrome({
    title: "Pavlus Core lessons",
    description: "Follow a message through the engine and its plugins.",
    active: "development",
    css: asset("development.css") + asset("core-lessons.css") + asset("engine-course.css"),
    scripts,
    body: render("core-lessons", {
      ...checkInExamples(),
      ...lifetimeSources(),
      setup: fragment(
        pre("Terminal", "node --version\nmkdir tiny-engine\ncd tiny-engine"),
      ),
      checkout: fragment(
        pre(
          "Terminal",
          "git clone https://github.com/rysev-a/pavlus.git\ncd pavlus\nnpm ci\nnode framework/core/examples/00-engine.js",
        ),
      ),
      counter: excerpt("00-engine.js", sketch, "function counter", "let count"),
      store: excerpt("00-engine.js", sketch, "let count"),
      test: code(
        "00-engine.js · test",
        `import assert from "node:assert/strict";

assert.deepEqual(counter({ id: "increment", injected: { store: 4 } }), [
  { plugin: "store", type: "set", value: 5 },
]);
assert.deepEqual(counter({ id: "unknown", injected: { store: 4 } }), []);`,
      ),
      install: code("01-counter.ts", core("01-counter.ts")),
      increment: code("increment.ts", example("increment.ts")),
      markup: fragment(pre("counter.pavlus", counter, { lang: "pavlus" })),
      effects: excerpt(
        "state-view.ts",
        helpers,
        "import ",
        "export function withState",
      ),
      wrapper: excerpt(
        "state-view.ts",
        helpers,
        "export function withState",
        "export abstract",
      ),
      wrapped: excerpt(
        "counter.test.ts",
        test,
        "  const wrapped =",
        "  const expected",
      ),
      base: excerpt("state-view.ts", helpers, "export abstract"),
      subclass: code("counter.ts", example("counter.ts")),
      comparison: excerpt(
        "counter.test.ts",
        test,
        "import ",
        'test("invisible',
      ),
      decorate: excerpt("report.ts", report, "import ", "type Report ="),
      report: excerpt("report.ts", report, "type Report ="),
      start: code("start.ts", example("start.ts")),
      observe: excerpt("run.mjs", run, "const app =", "app.dispatch"),
      queue: code(
        "Engine · dispatch",
        `queue = [];
running = false;

dispatch = (message) => {
  this.queue.push(message);
  if (!this.running) this.processQueue();
};

processQueue() {
  this.running = true;
  try {
    for (const next of this.queue) this.handleMessage(next);
  } finally {
    this.queue.length = 0;
    this.running = false;
  }
}`,
      ),
      decisions: excerpt(
        "02-replies.ts",
        replies,
        "function counter",
        "let count",
      ),
      write: excerpt("02-replies.ts", replies, "let count", "const log ="),
      replies: code("02-replies.ts", replies),
      open: excerpt("cards.ts", cards, "import ", "const log ="),
      load: excerpt("cards.ts", cards, "const log =", "engine.dispatch("),
      close: excerpt("cards.ts", cards, "engine.dispatch(", "remove();"),
      removeLoader: excerpt("cards.ts", cards, "remove();"),
      dispatchCode: excerpt(
        enginePath,
        engine,
        "  dispatch =",
        "  protected handleMessage(",
      ),
      handleMessage: excerpt(
        enginePath,
        engine,
        "  protected handleMessage(",
        "  /** Explicit host operation",
      ),
      adapter: code(
        "store.ts",
        `const values = new Map<string, number>();
const store = {
  injectMessage: () => values.get("count") ?? 4,
  handle(effect: { value: number }) {
    values.set("count", effect.value);
  },
};`,
      ),
      commands: fragment(
        pre(
          "Terminal",
          `node framework/core/examples/00-engine.js
node framework/core/examples/01-counter.ts
node docs/site/examples/development/run.mjs
node framework/core/examples/02-replies.ts
node docs/site/examples/development/cards.ts`,
        ),
      ),
    })
      .replace('<div id="check-in-lab">', (tag) => tag + checkIn)
      .replace('<div id="engine-course">', (tag) => tag + course)
      .replace('<div id="engine-walk">', (tag) => tag + walkthrough)
      .replace('<div id="lifetime-lab">', (tag) => tag + lab)
      .replace(
        '<div id="live-counter">',
        (tag) => tag + renderToString(compileToView(counter), initial),
      )
      .replace(
        '<div id="counter-trace">',
        (tag) =>
          tag +
          renderToString(
            compileToView(asset("counter-trace.pavlus")),
            counterTrace("mounted", []),
          ),
      ),
  });
}
