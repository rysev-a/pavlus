import { render, fragment, child } from "./components.ts";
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

function intro() {
  return render("intro-page");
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
      <h3>Where to go next</h3><div class="next-links"><a href="docs.html#compiler-diagrams">Compiler diagrams →</a><a href="docs.html#keyed-lists">How rows update →</a><a href="composition/index.html">Capture and bubbling →</a><a href="modules.html">Browser to PostgreSQL →</a></div>`,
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
  return { name, label: name.split("/").at(-1), code: fragment(code) };
}
function editor(files: Lesson["files"]) {
  return child("lesson-editor", { files: files.map(source) });
}
function guide() {
  return render("reading-list", {
    lessons: lessons.map((lesson, i) => ({
      ...lesson,
      number: i + 1,
      prose: fragment(lesson.text),
      tip: fragment(lesson.tip),
      extra: fragment(lesson.extra ?? ""),
      editor: editor(lesson.files),
    })),
  });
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
  return render("routing", { editor: editor(files) });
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
