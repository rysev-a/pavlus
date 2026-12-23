import { createRequire } from "node:module";
import {
  analyze,
  keyOf,
  unwrap,
  walk,
  type Node,
  type HandlerAccess,
} from "./access.ts";

const requireCompiler = createRequire(import.meta.url);

function properties(n: Node | undefined) {
  const result = new Map<string, Node>();
  if (n?.type !== "ObjectExpression") return;
  for (const p of n.properties) {
    const key = keyOf(p);
    if (
      p.kind !== "init" ||
      key === undefined ||
      key === "__proto__" ||
      result.has(key)
    )
      return;
    result.set(key, unwrap(p.value));
  }
  return result;
}

const quote = JSON.stringify;
function bindRoutes(keys: string[], render: Set<string>) {
  const bindings = keys.map((key, i) => {
    const handler = `h[${quote(key)}]`;
    return `const f${i}=${render.has(key) ? `commit(${handler})` : handler};`;
  });
  const cases = keys.map((key, i) => `case ${quote(key)}:return f${i};`);
  return `(h,commit)=>{${bindings.join("")}return id=>{switch(id){${cases.join("")}}}}`;
}

function specialize(base: string, keys: string[]) {
  const cases = keys.map(
    (key) => `case ${quote(key)}:{
    const fn=this[${quote(key)}];
    if(typeof fn==="function")return fn;
    return super[${base}.resolveHandler](id,true);
  }`,
  );
  // Preserve overridden methods, non-functions, child routes and wildcards.
  return `;[${base}.resolveHandler](id){
    switch(id){${cases.join("")}}
    return super[${base}.resolveHandler](id)
  }`;
}

/** Specialize static routes. Never prune effects or renders using a partial analysis. */
export function compileApplication(
  code: string,
  file: string,
  linkTemplates = false,
) {
  if (!code.includes("@pavlus/client")) return null;
  // Template-only users do not need the optional application parser.
  const { parseSync }: typeof import("rolldown/utils") =
    requireCompiler("rolldown/utils");
  const { RolldownMagicString }: typeof import("rolldown") =
    requireCompiler("rolldown");
  const { program, errors } = parseSync(file, code);
  if (errors.length) return null;
  const roots = new Set<string>(),
    bases = new Set<string>(),
    stores = new Set<string>();
  const functions = new Map<string, Node>();
  const ambiguous = new Set<string>();
  function record(name: string, fn: Node) {
    if (functions.has(name)) ambiguous.add(name);
    functions.set(name, fn);
  }
  const classes: Node[] = [];
  const calls: Node[] = [];
  const shadowed = new Set<string>();
  const output = new RolldownMagicString(code);
  const handlers: HandlerAccess[] = [];
  const isFn = (n: Node) =>
    [
      "FunctionDeclaration",
      "FunctionExpression",
      "ArrowFunctionExpression",
    ].includes(n?.type);
  for (const statement of program.body) {
    if (
      statement.type !== "ImportDeclaration" ||
      statement.importKind === "type"
    )
      continue;
    for (const spec of statement.specifiers) {
      if (
        spec.type !== "ImportSpecifier" ||
        spec.importKind === "type" ||
        spec.imported.type !== "Identifier"
      )
        continue;
      const name = spec.local.name;
      if (statement.source.value === "@pavlus/client") {
        if (spec.imported.name === "compileApp") roots.add(name);
        if (spec.imported.name === "Component") bases.add(name);
      }
      if (
        ["@pavlus/client/plugins/store", "@pavlus/client/plugins"].includes(
          statement.source.value,
        ) &&
        spec.imported.name === "storeEffector"
      )
        stores.add(name);
    }
  }
  if (!roots.size && !bases.size) return null;
  // A local binding of the same name makes import identity ambiguous.
  function binding(n: Node) {
    if (n?.type === "Identifier") shadowed.add(n.name);
    else if (n?.type === "ObjectPattern")
      for (const p of n.properties) binding(p.value ?? p.argument);
    else if (n?.type === "ArrayPattern") n.elements.forEach(binding);
    else if (n?.type === "AssignmentPattern") binding(n.left);
    else if (n?.type === "RestElement") binding(n.argument);
  }
  walk(program, (n, parent) => {
    if (n.id) binding(n.id);
    if (Array.isArray(n.params)) n.params.forEach(binding);
    if (n.type === "CatchClause") binding(n.param);
    if (n.type === "ClassDeclaration" && bases.has(n.superClass?.name))
      classes.push(n);
    if (
      n.type === "CallExpression" &&
      roots.has(n.callee.name) &&
      n.arguments.length === 1
    )
      calls.push(n);
    if (n.type === "FunctionDeclaration" && n.id && n.body)
      record(n.id.name, n);
    if (
      n.type === "VariableDeclarator" &&
      parent?.kind === "const" &&
      isFn(n.init)
    )
      record(n.id.name, n.init);
  });
  for (const name of ambiguous) functions.delete(name);
  for (const cls of classes) {
    const base = cls.superClass.name;
    if (shadowed.has(base) || base === "id") continue;
    const methods = new Map<string, Node>();
    for (const m of cls.body.body) {
      const key = keyOf(m);
      if (
        !m.static &&
        m.value?.body &&
        (m.kind === "method" ||
          (m.type === "PropertyDefinition" && isFn(m.value))) &&
        key &&
        !key.startsWith("_") &&
        !(key in Object.prototype) &&
        !["view", "children", "routing", "dispatch"].includes(key)
      )
        methods.set(key, m.value);
    }
    if (!methods.size) continue;
    for (const [id, fn] of methods)
      handlers.push({
        owner: cls.id?.name ?? "default",
        id,
        ...analyze(fn, stores, functions, methods),
      });
    output.appendLeft(cls.body.end - 1, specialize(base, [...methods.keys()]));
  }
  for (const call of calls) {
    if (shadowed.has(call.callee.name)) continue;
    const options = call.arguments[0];
    const props = properties(options);
    if (!props) continue;
    const table = properties(props.get("handlers"));
    const render = props.get("render");
    if (
      !table?.size ||
      render?.type !== "ArrayExpression" ||
      !render.elements.every(
        (e: Node) => e?.type === "Literal" && table.has(e.value),
      )
    )
      continue;
    const owner = "compileApp@" + code.slice(0, call.start).split("\n").length;
    for (const [id, value] of table) {
      const fn =
        value.type === "Identifier" ? functions.get(value.name) : value;
      handlers.push({
        owner,
        id,
        ...(fn && isFn(fn)
          ? analyze(fn, stores, functions, new Map())
          : { reads: ["*"], writes: ["*"] }),
      });
    }
    output.appendLeft(
      options.end,
      "," +
        bindRoutes(
          [...table.keys()],
          new Set(render.elements.map((e: Node) => e.value)),
        ),
    );
  }
  if (!handlers.length) return null;
  // Encode the specialization in the module identity. Two applications sharing
  // a template can compile concurrently, with no global registry or build order.
  if (linkTemplates) {
    const paths = [...new Set(handlers.flatMap((h) => h.writes))]
      .filter(
        (p) => p === "*" || /^[a-zA-Z_$][\w$]*(\.[a-zA-Z_$][\w$]*)*$/.test(p),
      )
      .sort()
      .slice(0, 31);
    if (paths.length)
      for (const statement of program.body) {
        if (
          statement.type !== "ImportDeclaration" ||
          statement.importKind === "type"
        )
          continue;
        const source = statement.source;
        if (source.value.endsWith(".pavlus"))
          output.appendLeft(
            source.end - 1,
            "?pavlusFields=" + encodeURIComponent(paths.join(",")),
          );
      }
  }
  return {
    code: output.toString(),
    map: JSON.parse(
      output
        .generateMap({ source: file, includeContent: true, hires: true })
        .toString(),
    ),
    handlers,
  };
}
