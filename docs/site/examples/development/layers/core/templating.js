import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { parseFragment } from "parse5";

const field = key => `data[${JSON.stringify(key)}]`;

function expression(value) {
  const match = value.match(/^{{(\w+)}}$/);
  return match ? field(match[1]) : JSON.stringify(value);
}

function message(value) {
  const match = value.match(/^([\w.-]+)(?:\((\w+)\))?$/);
  if (!match) throw new Error("Invalid action: " + value);
  const [, id, key] = match;
  const payload = key ? ", payload: " + field(key) : "";
  return `{ id: ${JSON.stringify(id)}${payload} }`;
}

function emit(node, indent, functions) {
  if (node.nodeName === "#text") {
    const text = node.value.trim();
    return text ? expression(text) : "";
  }
  if (!node.tagName) return "";

  const attrs = [];
  const events = [];
  const directives = {};
  for (const { name, value } of node.attrs) {
    if (name === "each" || name === "if") directives[name] = value;
    else if (name.startsWith("@")) events.push(JSON.stringify(name.slice(1)) + ": " + message(value));
    else attrs.push(JSON.stringify(name) + ": " + expression(value));
  }

  const { each, if: condition } = directives;
  let result;
  if (node.tagName === "slot") {
    result = "..." + field(node.attrs.find(attr => attr.name === "name").value);
  } else {
    const children = emitChildren(node, each ? "  " : indent, functions);
    const args = [JSON.stringify(node.tagName), children];
    if (attrs.length || events.length) args.push("{" + attrs.join(", ") + "}");
    if (events.length) args.push("{" + events.join(", ") + "}");
    result = "element(" + args.join(", ") + ")";
  }
  if (each) {
    const name = node.tagName === "tr" && !functions.has("row")
      ? "row" : "render" + functions.size;
    functions.set(name, `export function ${name}(data) {
  return ${result};
}`);
    result = `...${field(each)}.map(${name})`;
  }
  return condition ? `...(${field(condition)} ? [${result}] : [])` : result;
}

function emitChildren(node, indent, functions) {
  const next = indent + "  ";
  const parts = node.childNodes.map(child => emit(child, next, functions)).filter(Boolean);
  if (!parts.length) return "[]";
  if (parts.length === 1 && !parts[0].includes("\n")) return "[" + parts[0] + "]";
  return "[\n" + next + parts.join(",\n" + next) + "\n" + indent + "]";
}

export function compile(html) {
  const functions = new Map();
  const nodes = emitChildren(parseFragment(html), "  ", functions);
  const helpers = [...functions.values()].join("\n\n");
  return `// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

${helpers ? helpers + "\n\n" : ""}export function template(data) {
  return ${nodes};
}
`;
}

export function buildTemplate(root = new URL("../", import.meta.url)) {
  const templates = new URL("templates/", root);
  const folder = existsSync(templates) ? templates : root;
  const files = folder === root ? ["table.html"] : readdirSync(folder);
  for (const file of files) {
    if (!file.endsWith(".html") || file === "index.html") continue;
    const input = new URL(file, folder);
    const output = new URL(file.replace(/\.html$/, ".js"), folder);
    const source = compile(readFileSync(input, "utf8"));
    if (!existsSync(output) || readFileSync(output, "utf8") !== source) {
      writeFileSync(output, source);
    }
  }
}

if (import.meta.main) buildTemplate();
