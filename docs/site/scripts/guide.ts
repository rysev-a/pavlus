import { readFileSync } from "node:fs";
import { bundle } from "./bundle.ts";
import { asset, learningPath } from "./components.ts";
import { chrome, pre } from "./page.ts";

const example = (file: string) =>
  readFileSync(
    new URL("../examples/" + file, import.meta.url),
    "utf8",
  ).trimEnd();
const setup = `git clone https://github.com/rysev-a/pavlus.git
cd pavlus
npm ci`;

export async function quickStart() {
  const { scripts } = await bundle("examples/quickstart/main.ts");
  return chrome({
    title: "Quick start · Pavlus Guides",
    description:
      "Run a three-line Pavlus template, connect a click and edit the counter locally.",
    active: "guides",
    css: asset("guides.css"),
    scripts,
    body: `<main class="wrap walkthrough">
    <span class="part-badge">Quick start · Frontend</span>
    <h1>Build a page counter</h1>
    <p class="lead">Click <b>Read a page</b> to try this template.</p>
    <div class="try-it">
      ${pre("counter.pavlus", example("quickstart/counter.pavlus"), { lang: "pavlus" })}
      <section class="preview codecard">
        <div class="codecard-title">Live preview</div>
        <div id="app"></div>
      </section>
    </div>
    <p>Indent to put both elements inside the <code>div</code>. Use <code>{pages}</code> to show the count and <code>@click=read</code> to handle the button.</p>
    <h2>Run it locally</h2>
    <p>Use Node.js 24 and npm. If you already installed the workspace, run just the last command from the repository root.</p>
    ${pre("Terminal", setup + "\nnpx vite docs/site/examples/quickstart")}
    <p>Open the URL Vite prints. Edit <code>docs/site/examples/quickstart/counter.pavlus</code>, change the label to <b>One more page</b> and save.</p>
    <h2>Make each click count twice</h2>
    <p>In <code>main.ts</code>, change <code>state.pages + 1</code> to <code>state.pages + 2</code>. Click twice and check that you see <b>Pages read: 4</b>.</p>
    ${pre("main.ts", example("quickstart/main.ts"), { lang: "ts" })}
    <details>
      <summary>Show the HTML and Vite setup</summary>
      <div class="stack">
        ${pre("index.html", example("quickstart/index.html"))}
        ${pre("vite.config.mjs", example("quickstart/vite.config.mjs"), { lang: "ts" })}
      </div>
    </details>
    <h2>Keep building</h2>
    ${learningPath()}
    <a class="cta primary" href="guide.html">Build a reading list →</a>
  </main>`,
  });
}

export function backendGuide() {
  return chrome({
    title: "Serve a book from Node.js · Pavlus Guides",
    description: "Build a single JSON route and use it in the reading list.",
    active: "backend",
    css: asset("guides.css"),
    body: `<main class="wrap walkthrough">
    <span class="part-badge">Backend · Node.js</span>
    <h1>Serve a book from Node.js</h1>
    <p class="lead">Replace the reading list’s sample file with one HTTP route. All you need is Node.js 24 and the Pavlus checkout.</p>
    <h2>Start the API</h2>
    <p>From the <a href="guides.html">quick start</a> repository root, run the server and leave it open.</p>
    ${pre("Terminal 1", "node docs/site/examples/reading-list/server.ts")}
    <p>In a second terminal, request the book. Look for <b>The Odyssey</b> in the response.</p>
    ${pre("Terminal 2", "curl http://127.0.0.1:3030/books.json")}
    <h2>Change the response</h2>
    <p>Open <code>docs/site/examples/reading-list/server.ts</code>. The route sends <code>books.list</code> to the handler. Change the book’s title inside <code>http.json</code>, restart the server and repeat the request.</p>
    ${pre("server.ts", example("reading-list/server.ts"), { lang: "ts" })}
    <h2>Connect the reading list</h2>
    <p>Run Vite from the repository root in the second terminal. The example’s Vite configuration forwards <code>/books.json</code> to your server when you set <code>CATALOG_URL</code>.</p>
    ${pre("Terminal 2", "CATALOG_URL=http://127.0.0.1:3030 npx vite docs/site/examples/reading-list")}
    <p>Open the URL Vite prints, select <b>HTTP</b> and click <b>Load another book</b>. Your title should appear on the third card. Try <b>Mark read</b> on that card.</p>
    <p>Review <a href="guide.html#http">the frontend request</a> or see how <a href="docs.html#server">a PostgreSQL query</a> fits into a handler.</p>
    <div class="cta-row"><a class="cta primary" href="orbit-guide.html">Build Orbit →</a><a class="cta" href="workshop.html">Create a user</a><a class="cta" href="orbit.html">Trace a post</a></div>
  </main>`,
  });
}
