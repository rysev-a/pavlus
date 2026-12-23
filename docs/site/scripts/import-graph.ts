import { posix } from "node:path";
import { parseSync } from "vite";
import { hlPavlus, hlTs } from "./highlight.ts";

// These columns arrange the example's files. Only a source import between
// two displayed files can create an arrow. Package imports stay off the graph.
const directories = {
  frontend: [
    ["main.ts", "scenario.ts"],
    ["mount.ts"],
    ["Projects.ts", "projects.pavlus"],
  ],
  backend: [["routes.ts", "server.ts"], ["app.ts"], ["projects.ts"]],
};

// Keep the cards short enough to read side by side. Match inside the parsed
// symbol so edits to the example flow through to the diagram at build time.
const excerpts: Record<string, RegExp> = {
  "main.ts": /(document)(\.querySelector)(\("#app"\)!)/,
  "scenario.ts": /(fetch\()("\/__trace\/")( \+ rid\))/,
  "mount.ts": /app: new Projects\(view\)/,
  "projects.pavlus": /(button\.[^(]+)(\(.*?\))/,
  "routes.ts": /"GET .*?": ".*?"/,
  "server.ts": /await http\.listening\(\)/,
  "app.ts": /return handle\(msg\).*;/,
  "load()": /url: "[^"]+"/,
  "loaded()": /(store\.set\()("[^"]+", data\.\w+)/,
  "failed()": /store\.set\("[^"]+"/,
  "paint()": /(this\.view\.diff\()(.*?\))/,
  "handle()": /switch \(.*?\)/,
  "pg.query()": /pg\.query\(/,
  SQL: /from \w+/,
  "http.json()": /(http\.json\()(.*?\))/,
};

type SymbolRange = { name: string; first: number; last: number };
function inspect(file: string, code: string) {
  const imports: { target: string; line: number }[] = [];
  const symbols: SymbolRange[] = [];
  const line = (offset: number) => code.slice(0, offset).split("\n").length;
  function symbol(name: string, node: { start: number; end: number }) {
    symbols.push({ name, first: line(node.start), last: line(node.end) });
  }

  if (file.endsWith(".pavlus")) {
    const start = code.indexOf("@click=load");
    if (start < 0) throw new Error("Missing load binding in " + file);
    symbol("@click=load", { start, end: start });
  } else {
    const { program, errors } = parseSync(file, code);
    if (errors.length) throw new Error("Cannot parse " + file);
    for (const statement of program.body) {
      if (statement.type === "ImportDeclaration") {
        const path = statement.source.value;
        if (path.startsWith("."))
          imports.push({
            target: posix.join(posix.dirname(file), path),
            line: line(statement.start),
          });
      }
      const node =
        statement.type === "ExportNamedDeclaration"
          ? statement.declaration
          : statement;
      if (node?.type === "FunctionDeclaration" && node.id) {
        symbol(node.id.name + "()", node);
      } else if (node?.type === "ClassDeclaration") {
        for (const method of node.body.body)
          if (
            method.type === "MethodDefinition" &&
            method.kind === "method" &&
            method.key.type === "Identifier"
          )
            symbol(method.key.name + "()", method);
      } else if (node?.type === "VariableDeclaration" && node !== statement) {
        for (const item of node.declarations)
          if (item.id.type === "Identifier") symbol(item.id.name, node);
      } else if (
        node?.type === "ExpressionStatement" &&
        node.expression.type === "CallExpression" &&
        node.expression.callee.type === "Identifier"
      ) {
        symbol(node.expression.callee.name + "()", node);
      }
    }
  }
  return { file, symbols, imports };
}

export function importGraph(
  sources: Map<string, string>,
  locations: { name: string; file: string; line: number }[],
) {
  // The backend runs both halves of the request in handle(). Give the
  // packet separate stops at the same statements the editor highlights.
  const statements = new Map([
    ["projects.list", "pg.query()"],
    ["PostgreSQL", "SQL"],
    ["projects.listed", "http.json()"],
  ]);
  return Object.entries(directories).map(([directory, layout]) => {
    const columns = layout.map((column) =>
      column.map((name) => {
        const file = "applications/flow-example/" + directory + "/" + name;
        const code = sources.get(file);
        if (!code) throw new Error("Missing example source " + file);
        const node = inspect(file, code);
        for (const location of locations) {
          const label = statements.get(location.name);
          if (location.file === file && label)
            node.symbols.push({
              name: label,
              first: location.line,
              last: location.line,
            });
        }
        const lines = code.split("\n");
        const symbols = node.symbols.map((symbol) => {
          const body = lines.slice(symbol.first - 1, symbol.last).join("\n");
          const pattern = excerpts[name] ?? excerpts[symbol.name];
          const match = pattern && body.match(pattern);
          if (!match)
            throw new Error("Missing excerpt for " + file + " " + symbol.name);
          // A capture boundary is a safe wrap point for long expressions.
          const excerpt =
            match.length > 1 ? match.slice(1).join("\n") : match[0];
          const highlight = name.endsWith(".pavlus") ? hlPavlus : hlTs;
          return { ...symbol, excerpt: highlight(excerpt) };
        });
        return { ...node, symbols };
      }),
    );
    const files = new Set(columns.flat().map(({ file }) => file));
    for (const node of columns.flat())
      node.imports = node.imports.filter(({ target }) => files.has(target));
    return { directory, columns };
  });
}
