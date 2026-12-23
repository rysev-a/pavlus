import {
  codeLines,
  gutterStart,
  highlighted,
  hlPavlus,
  hlTs,
} from "./highlight.ts";
import { compileExample, type Compiled } from "./run.ts";
import { esc, type TreeNode } from "./svg.ts";

// One example exercises all three paths with the actual generated diff.
export function usersPipeline() {
  const ada = { id: 1, name: "Ada" };
  const lin = { id: 2, name: "Lin" };
  const prev = { users: [ada, lin] };
  return compileExample({
    id: "users",
    title: "A keyed list",
    template: "ul.users\n  for user in users key user.id\n    li {user.name}",
    state: prev,
    steps: [
      {
        label: "Rename Lin",
        prev,
        next: { users: [ada, { ...lin, name: "Mira" }] },
      },
      { label: "Move Lin first", prev, next: { users: [lin, ada] } },
      { label: "No change", prev, next: prev },
    ],
    intro: "",
    notes: [],
    diagram: "list",
  });
}

function branches(nodes: TreeNode[]): string {
  return `<ul>${nodes
    .map((node) => {
      const [kind, ...parts] = node.title.split("  ");
      const label = node.virtual ? node.title : parts.join("  ");
      const name = kind === "el" ? label.split(/[ (]/)[0] : label;
      const reads = node.dep?.replace(/^reads: /, "");
      return `<li><div class="syntax-node">
      <span class="node-id">${esc(node.sub?.replace("nid ", "#") ?? "↳")}</span>
      <samp>${esc(name)}</samp>${reads ? `<span class="reads">${reads.startsWith("—") ? "static" : "reads " + esc(reads)}</span>` : ""}
      </div>${node.children ? branches(node.children) : ""}</li>`;
    })
    .join("")}</ul>`;
}

const icons = {
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4",
  tree: "M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4 M6 16v-4h12v4",
  view: "M3 4h18v16H3z M3 9h18 M6 6.5h.2 M9 6.5h.2",
  diff: "M4 7h15l-4-4 M20 17H5l4 4 M7 12h10",
};
function icon(kind: keyof typeof icons) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[kind]}"/></svg>`;
}

// Reflow the actual compiler data at the reader's font size. The full module
// and intermediate values remain selectable, including when opened offline.
export function compilerFigure(c: Compiled) {
  const file = esc(c.ex.id) + ".pavlus";
  const state = JSON.stringify(c.ex.state);
  return `<figure class="compiler-figure" aria-label="Compilation of ${file}">
    <div class="compiler-input">
      <div class="compiler-source">
        <strong>${icon("file")}${file}</strong>
        <pre><code class="hl" style="${gutterStart(1)}">${codeLines(hlPavlus(c.ex.template))}</code></pre>
      </div>
      <span class="parse-arrow" aria-hidden="true"></span>
      <div class="compiler-tree">
        <strong>${icon("tree")}Syntax tree <small>Node dependencies</small></strong>
        ${branches(c.astTree.children ?? [])}
      </div>
    </div>
    <div class="compiler-bridge"><span>codegen.generate()</span></div>
    <div class="compiler-output">
      <div class="render-result">
        <strong>${icon("view")}render(state)</strong>
        <small>Input state</small><pre>${highlighted("JSON", state)}</pre>
        <small>HTML from the rendered nodes</small><pre>${highlighted("HTML", c.html)}</pre>
      </div>
      <div class="diff-result">
        <strong>${icon("diff")}diff(prev, next)</strong>
        <div data-example="${esc(c.ex.id)}"></div>
      </div>
    </div>
    <details>
      <summary>Inspect generated JavaScript and intermediate values</summary>
      <div class="codecard">
        <div class="codecard-title">${file} · compiled module</div>
        <pre><code class="hl" style="${gutterStart(1)}">${codeLines(hlTs(c.code))}</code></pre>
      </div>
      <div class="grid2">
        <div class="codecard"><div class="codecard-title">AST and dependencies</div><pre>${highlighted("trace", c.astListing)}</pre></div>
        <div class="codecard"><div class="codecard-title">Virtual nodes</div><pre>${highlighted("trace", c.vnodesTree)}</pre></div>
      </div>
    </details>
  </figure>`;
}
