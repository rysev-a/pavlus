import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bundle } from "./bundle.ts";

import { highlighted } from "./highlight.ts";
import { chrome } from "./page.ts";

const repo = "https://github.com/rysev-a/pavlus";
const directory = "docs/site/examples/reading-list";
const example = join(import.meta.dirname, "../examples/reading-list");
const read = (file: string) =>
  readFileSync(join(example, file), "utf8").trimEnd();
const setup = `git clone ${repo}.git
cd pavlus
npm ci
cd ${directory}
npx vite`;

const reset = `<button class="restart" type="button" id="restart"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/></svg>Reset</button>`;
function intro() {
  return `<main class="wrap learn introduction">
    <div class="learn-head">
      <div><div class="eyebrow">Frontend · Introduction</div>
      <h1>How Pavlus works</h1>
      <p>In the Pavlus TypeScript client, a handler is a function that takes a message and the current state. It returns instructions called effects. Plugins carry them out.</p>
      <code class="signature">app(<b>message</b>, <b>state</b>) → <b>effects[]</b></code></div>
      <a class="cta primary" href="guide.html">Build a reading list →</a>
    </div>
    <div class="lab intro-lab"></div>
    <section class="principles">
      <h2>Where does the code go?</h2>
      <p>Start with one question. Does this line describe the screen, make a decision or interact with the outside world?</p>
      <div class="responsibilities">
        <div><code>book.pavlus</code><h3>Describe the screen</h3><p>The template reads <code>{action}</code> and names the click. It can repeat rows and show a branch. Prepare labels, filters and sorting in TypeScript.</p></div>
        <div><code>book.ts</code><h3>Make the decision</h3><p>A pure handler returns the same effects for the same message and state. You can test a click by calling the handler with two plain objects.</p></div>
        <div><code>start.ts</code><h3>Connect the plugins</h3><p>The core runs the effects in order. A plugin can answer with another message. That’s how a store write leads to a second call to the handler.</p></div>
      </div>
    </section>
    <section class="conclusion">
      <div><h2>Grow one book into a shelf</h2><p>Give each row a key, reuse the handler and load another book over HTTP.</p></div>
      <a class="cta primary" href="guide.html">Start the guide →</a>
    </section>
  </main>`;
}

type Lesson = {
  id: string;
  label: string;
  title: string;
  text: string;
  tip: string;
  mode: "book" | "shelf" | "catalog";
  files: [string, RegExp?][];
  extra?: string;
};

const lessons: Lesson[] = [
  {
    id: "start",
    label: "Run the app",
    title: "Start with a working button",
    mode: "book",
    text: `Use the preview here or run the same example locally. You’ll need basic TypeScript and HTML. For local work, use Node.js 24 and npm. The example uses the framework packages in the Pavlus workspace.`,
    tip: `Click <b>Mark read</b>, then <b>Mark unread</b>. The book returns to its starting state. Reset starts a fresh app at any time.`,
    files: [
      ["Terminal"],
      ["index.html", /id="app"|main.ts/],
      ["vite.config.mjs", /pavlus\(\)/],
      ["main.ts", /openBook\(target/],
      ["start.ts", /app: book|createStorePlugin\(garden/],
    ],
    extra: `<p>Already in the repository? Start with <code>npm ci</code> at its root. Open the URL Vite prints. The <b>One book</b>, <b>Shelf</b> and <b>HTTP</b> links match the examples in this guide.</p>
    <h3>How the app starts</h3><p><code>main.ts</code> finds the empty <code>#app</code> element and passes it to <code>openBook</code> in <code>start.ts</code>. There, <code>createApp</code> connects the book’s view and handler to two plugins. The store holds the initial book. The DOM plugin draws it inside <code>#app</code>. The optional <code>onStep</code> observer powers the trace in this guide.</p>`,
  },
  {
    id: "template",
    label: "Write a template",
    title: "Give the click a name",
    mode: "book",
    text: `Indentation nests elements in a <code>.pavlus</code> file. Braces read a value. <code>@click=toggle</code> gives the click a message ID. The Vite plugin compiles the template into <code>render</code> for the first screen and <code>diff</code> for later edits.`,
    tip: `Click the button and find <code>toggle</code> in the trace. In <b>book.ts</b>, find the line that chooses the next button label.`,
    files: [
      ["book.pavlus", /button/],
      ["book.ts", /action:|viewOf\(template/],
      ["vite.config.mjs", /plugins/],
    ],
    extra: `<p><code>viewOf</code> runs <code>display</code> to prepare data for the template. The function chooses the button label from <code>book.read</code>. The template reads the resulting <code>action</code> field.</p><p><b>Try an edit locally.</b> Change “Mark read” to “Finished” in <code>display</code>. Save, then reload the page. The label changes and the message ID stays the same.</p>`,
  },
  {
    id: "effects",
    label: "Update state",
    title: "Return an effect, then paint",
    mode: "book",
    text: `The core calls <code>handleBook(message, state)</code>. On <code>toggle</code> it returns a request to change one field. The store keeps the previous state intact and sends <code>paint</code> when the write changes the value. The handler uses both snapshots to calculate DOM patches.`,
    tip: `Mark the book as read. Expand <b>Message trace</b> and compare the <code>store.set</code> and <code>dom.update</code> effects.`,
    files: [
      ["book.ts", /store\.set|DomPlugin.update/],
      ["start.ts", /app: book|createStorePlugin\(garden/],
      ["book.pavlus", /is-read|action/],
    ],
    extra: `<p><b>Why two messages?</b> A request to change state and the result of that change are separate events. In this example <code>onSuccess: "paint"</code> connects them. Mutating <code>state.read</code> in the handler would lose the old value that <code>diff</code> needs.</p>`,
  },
  {
    id: "children",
    label: "Compose a shelf",
    title: "Use the same handler for every book",
    mode: "shelf",
    text: `The shelf stores books by ID and prepares a list for the template. The loop key identifies the row across renders. The key on <code>+Book</code> identifies the child that should receive a message. The same stable ID connects them.`,
    tip: `Click the second book. Trace <code>book.time.toggle</code> into the child and find <code>books.time.read</code> on the outgoing effect. Only that book changes.`,
    files: [
      ["shelf.pavlus", /for row|\+Book/],
      ["shelf.ts", /namespace<|each:|scope:/],
      ["book.ts", /store\.set/],
      ["start.ts", /const books/],
    ],
    extra: `<div class="route"><div><b>Capture ↓</b><code>book.time.toggle → toggle</code><p>The parent passes only the selected book and the local message to <code>handleBook</code>.</p></div><div><b>Bubble ↑</b><code>read → books.time.read</code><p><code>namespace</code> adds the store path and reply prefix. The template’s <code>scope</code> targets patches to that row.</p></div></div>`,
  },
  {
    id: "http",
    label: "Load more books",
    title: "Let a plugin fetch the data",
    mode: "catalog",
    text: `The catalog returns a store effect for the loading state and an HTTP effect for the request. The HTTP plugin sends <code>loaded</code> or <code>failed</code>. Each reply describes another state change. The book handler stays the same.`,
    tip: `Select <b>Fail next request</b>, then load another book. Click <b>Try again</b> and mark the new book as read.`,
    files: [
      ["catalog.ts", /http\.request|case "loaded"|case "failed"/],
      ["shelf.pavlus", /loadLabel|if error/],
      ["start.ts", /createHttpPlugin\(/],
      ["books.json"],
    ],
    extra: `<p><b>What runs here?</b> The guide supplies a simulated response to the real HTTP plugin. The local example fetches <code>./books.json</code> from Vite. Replace that URL with an endpoint returning the same object shape to connect a backend.</p>`,
  },
  {
    id: "tests",
    label: "Test a decision",
    title: "Test a click with plain data",
    mode: "shelf",
    text: `Call the handler with a message and a book. Check the effect it returns and confirm the input stayed intact. The second test calls the parent to check the full store path and the reply address. Neither test needs a browser.`,
    tip: `Click the first book and compare the trace with the second assertion. The same local effect now carries the key <code>garden</code>.`,
    files: [
      ["book.test.ts", /expect\(/],
      ["book.ts", /store\.set/],
      ["shelf.ts", /namespace</],
    ],
    extra: `<p>Run <code>npx vitest run</code> from the reading-list directory. Add a test for a book with <code>read: true</code>. Its next effect should set <code>read</code> to <code>false</code>.</p>
      <h3>Where to go next</h3><div class="next-links"><a href="compiler/details/index.html">Compiler diagrams →</a><a href="compiler/lists/index.html">How rows update →</a><a href="composition/index.html">Capture and bubbling →</a><a href="modules.html">Browser to PostgreSQL →</a></div>`,
  },
];

function source([name, focus]: Lesson["files"][number]) {
  const text =
    name === "Terminal"
      ? setup
      : read(name === "books.json" ? "public/books.json" : name);
  const lines = text.split("\n");
  const code = highlighted(name, text)
    .split("\n")
    .map(
      (line, i) =>
        `<span class="src-line${focus?.test(lines[i]) ? " focus" : ""}" data-num="${i + 1}">${line}</span>`,
    )
    .join("\n");
  if (focus && !lines.some((line) => focus.test(line)))
    throw new Error(`Missing guide highlight in ${name}`);
  return `<pre tabindex="0" aria-label="${name}"><code>${code}</code></pre>`;
}
function editor(files: Lesson["files"]) {
  return `<div class="editor">
    <div class="filebar"><div class="files">${files.map(([name]) => `<button type="button">${name.split("/").at(-1)}</button>`).join("")}</div><button class="copy">Copy</button></div>
    ${files.map(source).join("")}
  </div>`;
}
function guide() {
  return `<main class="wrap learn tutorial">
    <div class="learn-head">
      <div><div class="eyebrow">Frontend · Hands-on guide</div><h1>Build a reading list</h1>
      <p>Start with one book. Add a shelf, fetch more books and test the behavior.</p></div>
      <div class="next-links"><a class="back" href="guides.html">← Quick start</a><a class="back" href="composition/index.html">Composition →</a></div>
    </div>
    <div class="course">
      <select aria-label="Choose a lesson" id="chapter-select">${lessons.map(({ id, label }, i) => `<option value="${id}">${i + 1} / ${lessons.length} · ${label}</option>`).join("")}</select>
      <nav class="lessons doc-tree" aria-label="Guide chapters">
        <div class="group">Reading list</div>
        ${lessons.map(({ id, label }) => `<a class="item" href="#${id}">${label}</a>`).join("")}
      </nav>
      <div class="chapter">
        <div class="lesson-body">${lessons
          .map(
            ({ id, title, text, tip, files, mode, extra }, i) => `
          <section hidden data-id="${id}" data-mode="${mode}">
            <div class="step-no">Lesson ${i + 1} of ${lessons.length}</div>
            <h2 tabindex="-1">${title}</h2><p>${text}</p>
            <div class="exercise"><b>Try it</b><div>${tip}</div></div>
            ${editor(files)}
            ${extra ?? ""}
          </section>`,
          )
          .join("")}</div>
        <aside class="preview">
          <div class="bar"><span class="live">Live preview</span>${reset}</div>
          <div class="canvas"><div id="app"></div><label id="failure" hidden><input type="checkbox" id="fail"> Fail next request</label></div>
          <details id="history"></details>
        </aside>
        <div class="pager"><a id="prev" href="guides.html">← Quick start</a><a class="cta primary" id="next" href="#template">Next →</a></div>
      </div>
    </div>
  </main>`;
}

function routing() {
  const files: Lesson["files"] = [
    ["routing/routes.ts", /routing:|\[prefix\]|"\/books\/:id"|"\/notes"/],
    ["routing/library.pavlus", /navigate|outlet/],
    ["routing/book.pavlus", /navigate|outlet/],
    ["routing/pages.ts", /route\.(params|hash|search)/],
    ["routing/mount.ts", /paintOnWrite|createRouterPlugin/],
    ["main.ts", /new Guide|const prefix/],
  ];
  return `<main class="wrap learn routing">
    <div class="learn-head">
      <div><div class="eyebrow">Frontend · Routing</div>
      <h1>Practice URL routing</h1>
      <p>The guide owns the first part of the URL. Edit the rest to choose a book, open its notes and change what you see.</p></div>
      <a class="back" href="composition/index.html">← Composition</a>
    </div>
    <section class="lab practice">
      <div class="task">
        <select id="practice" aria-label="Routing exercise"></select>
        <div id="instruction"></div>
        <button id="hint" type="button">Show example</button>
      </div>
      <form id="address">
        <div class="location">
          <label for="suffix" title="Fixed guide prefix"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span id="prefix"></span></label>
          <textarea id="suffix" rows="1" aria-label="Editable URL" aria-describedby="instruction" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
        </div>
        <button class="submit">Go →</button>
      </form>
      <div class="feedback"><output id="feedback" aria-live="polite"></output><button type="button" id="advance">Next exercise →</button></div>
    </section>
    <div class="routed">
      <section class="lab router-demo">
        <div class="bar"><span class="live">Live app</span><button id="reset-route" class="restart">Reset URL</button></div>
        <div id="outlet" class="canvas"></div>
        <p>Click a book or a tab to navigate. Use your browser’s Back and Forward buttons to replay the changes.</p>
      </section>
      <section class="lab inspector">
        <div class="bar"><h2>How Pavlus matches this URL</h2></div>
        <div class="match-key"><span>Parent</span><span>Pattern</span><span></span><span>Path left</span></div>
        <div id="match-list"></div>
        <div id="fields"></div>
      </section>
    </div>
    <div class="how">
      <section><h2>How nested routes work</h2>
      <p><b>1. Match the prefix.</b> The guide routes its fixed prefix to Library. The remaining <code>path</code> goes to the next component. Each <code>+outlet</code> renders the child selected by its parent.</p>
      <p><b>2. Capture the book.</b> <code>/books/:id</code> takes the next two segments. The child receives the ID in <code>route.params.id</code>. Everything matched so far becomes <code>route.base</code>.</p>
      <p><b>3. Navigate from the child.</b> Book can ask for <code>navigate("/notes")</code>. Pavlus adds the book’s base. The child never needs to know where this guide is hosted.</p>
      <p><b>4. Read the rest.</b> The query and fragment travel in <code>search</code> and <code>hash</code>. They can change the view while the same page stays mounted. An unmatched path reaches <code>*</code>.</p>
      <p><b>Try a different prefix.</b> <a href="guide.html#start">Run the reading list locally</a> and choose <b>Routing</b>. In <code>main.ts</code> the same components run under <code>/guide/routing</code>. Only the parent needs to know that prefix.</p>
      </section>
      <div id="route-source">${editor(files)}</div>
    </div>
    <div class="cta-row"><a class="cta primary" href="backend.html">Build a book API →</a></div>
  </main>`;
}

export async function learningPages() {
  const { scripts } = await bundle("scripts/learn-client.ts");
  const css =
    readFileSync(join(import.meta.dirname, "learn.css"), "utf8") +
    "\n" +
    read("style.css");
  return {
    routing: chrome({
      title: "Practice URL routing · Pavlus",
      description:
        "Practice nested routes, parameters, query strings and fragments in a working Pavlus app.",
      active: "routing",
      css: css + readFileSync(join(import.meta.dirname, "routing.css"), "utf8"),
      scripts: (await bundle("scripts/routing-client.ts")).scripts,
      body: routing(),
    }),
    intro: chrome({
      title: "How Pavlus works · Pavlus",
      description: "Trace one click through a Pavlus application.",
      active: "intro",
      css,
      scripts,
      body: intro(),
    }),
    guide: chrome({
      title: "Build a reading list · Pavlus",
      description:
        "Learn Pavlus with a working frontend example, from a single button to nested components and HTTP.",
      active: "guide",
      css,
      scripts,
      body: guide(),
    }),
  };
}
