// ESTree nodes from Rolldown. Only walk syntax, never evaluate application code.
export type Node = {
  type: string;
  start: number;
  end: number;
  [field: string]: any;
};
export function walk(
  node: Node,
  visit: (n: Node, parent?: Node) => void,
  parent?: Node,
) {
  if (!node?.type || typeof node.type !== "string") return;
  visit(node, parent);
  for (const [key, value] of Object.entries(node)) {
    if (
      [
        "typeAnnotation",
        "typeParameters",
        "returnType",
        "typeArguments",
        "parent",
      ].includes(key)
    )
      continue;
    if (Array.isArray(value)) for (const item of value) walk(item, visit, node);
    else if (value?.type) walk(value, visit, node);
  }
}
export function unwrap(n: Node): Node {
  while (
    [
      "TSAsExpression",
      "TSSatisfiesExpression",
      "TSNonNullExpression",
      "ParenthesizedExpression",
      "ChainExpression",
    ].includes(n?.type)
  )
    n = n.expression;
  return n;
}
export function keyOf(n: Node): string | undefined {
  const k = n.key ?? n.property;
  if (!n.computed && k?.type === "Identifier") return k.name;
  if (k?.type === "Literal" && ["string", "number"].includes(typeof k.value))
    return String(k.value);
}
export interface HandlerAccess {
  owner: string;
  id: string;
  reads: string[];
  writes: string[];
}

const join = (prefix: string, field: string) =>
  prefix ? prefix + "." + field : field;
function path(n: Node, names: Map<string, string>): string | undefined {
  n = unwrap(n);
  if (n?.type === "Identifier") return names.get(n.name);
  if (n?.type === "MemberExpression") {
    const base = path(n.object, names);
    if (base !== undefined) return join(base, keyOf(n) ?? "*");
  }
}
function literalPath(n: Node) {
  if (n?.type === "Literal" && typeof n.value === "string") return n.value;
  if (n?.type === "ArrayExpression")
    return n.elements
      .map((x: Node) => (x?.type === "Literal" ? x.value : "*"))
      .join(".");
  return "*";
}

export function analyze(
  fn: Node,
  stores: Set<string>,
  functions: Map<string, Node>,
  methods: Map<string, Node>,
) {
  const reads = new Set<string>(),
    writes = new Set<string>();
  const stack = new Set<Node>();
  let remaining = 128;
  function inspect(f: Node, args: Node[], sources: (string | undefined)[]) {
    if (--remaining < 0 || stack.has(f) || stack.size >= 8) {
      reads.add("*");
      writes.add("*");
      return;
    }
    stack.add(f);
    const names = new Map<string, string>();
    const values = new Map<string, Node>();
    function bind(pattern: Node, prefix: string) {
      if (pattern.type === "Identifier") names.set(pattern.name, prefix);
      else if (pattern.type === "AssignmentPattern") bind(pattern.left, prefix);
      else if (pattern.type === "ObjectPattern") {
        for (const prop of pattern.properties) {
          const field = join(prefix, keyOf(prop) ?? "*");
          reads.add(field);
          if (prop.value) bind(prop.value, field);
        }
      } else reads.add(join(prefix, "*"));
    }
    f.params.forEach((p: Node, i: number) => {
      if (sources[i] !== undefined) bind(p, sources[i]!);
      const arg = args[i] ?? (p.type === "AssignmentPattern" ? p.right : null);
      if (arg) values.set((p.left ?? p).name, arg);
    });
    function resolve(n: Node): Node {
      n = unwrap(n);
      if (n?.type === "Identifier") return values.get(n.name) ?? n;
      // Resolve spreads before passing an object across a helper boundary.
      if (
        n?.type === "ObjectExpression" &&
        n.properties.some((p: Node) => p.type === "SpreadElement")
      )
        return {
          ...n,
          properties: n.properties.map((p: Node) =>
            p.type === "SpreadElement"
              ? { ...p, argument: resolve(p.argument) }
              : p,
          ),
        };
      return n;
    }
    function merge(n: Node, base = "", depth = 0) {
      if (n?.type !== "ObjectExpression" || depth > 5) {
        writes.add(join(base, "*"));
        return;
      }
      for (const prop of n.properties) {
        if (prop.type === "SpreadElement")
          merge(prop.argument, base, depth + 1);
        else writes.add(join(base, keyOf(prop) ?? "*"));
      }
    }
    function write(method: string | undefined, params: Node[]) {
      const [first, second] = params.map(resolve);
      if (method === "merge") {
        if (first?.type === "ObjectExpression") merge(first);
        else if (literalPath(first) === "*") writes.add("*");
        else merge(second, literalPath(first));
      } else if (method === "update") {
        const draft = first?.params?.[0]?.name;
        const option = second?.properties?.find(
          (p: Node) => keyOf(p) === "path",
        );
        const prefix = option
          ? literalPath(option.value)
          : second?.type === "Identifier"
            ? "*"
            : "";
        if (!draft) {
          writes.add(join(prefix, "*"));
          return;
        }
        const roots = new Map([[draft, prefix]]);
        walk(first.body, (n, parent) => {
          if (
            n.type === "MemberExpression" &&
            parent?.object !== n &&
            !(parent?.left === n && parent?.operator === "=")
          ) {
            const key = path(n, roots);
            if (key) reads.add(key);
          }
          const target =
            n.type === "AssignmentExpression"
              ? n.left
              : n.type === "UpdateExpression" || n.operator === "delete"
                ? n.argument
                : undefined;
          if (target) {
            const key = path(target, roots);
            writes.add(key || "*");
          }
          if (n.type === "CallExpression") {
            if (
              n.callee.object?.name === "Object" &&
              keyOf(n.callee) === "assign" &&
              n.arguments[0]?.name === draft
            ) {
              for (const arg of n.arguments.slice(1)) merge(arg, prefix);
            } else writes.add(join(prefix, "*"));
          }
        });
      } else if (
        ["insert", "move", "remove"].includes(method ?? "") ||
        (method === "set" && second)
      )
        writes.add(literalPath(first) || "*");
      else writes.add("*");
    }
    walk(f.body, (n, parent) => {
      if (n.type === "VariableDeclarator" && n.init) {
        const source = path(n.init, names);
        if (source !== undefined) bind(n.id, source);
        if (n.id.type === "Identifier") values.set(n.id.name, resolve(n.init));
      }
      if (n.type === "Identifier" || n.type === "MemberExpression") {
        if (
          parent?.type === "MemberExpression" &&
          (parent.object === n || !parent.computed)
        )
          return;
        if (parent?.type === "Property" && parent.key === n && !parent.computed)
          return;
        if (
          parent?.type === "VariableDeclarator" &&
          (parent.id === n || parent.id.type === "ObjectPattern")
        )
          return;
        const key = path(
          parent?.callee === n && n.object ? n.object : n,
          names,
        );
        if (key !== undefined) {
          const callee = parent?.callee;
          if (
            callee &&
            (functions.has(callee.name) ||
              (callee.object?.type === "ThisExpression" &&
                methods.has(keyOf(callee) ?? "")))
          )
            return;
          reads.add(key || "*");
        }
      }
      if (
        n.type === "ObjectExpression" &&
        n.properties.some(
          (p: Node) => keyOf(p) === "plugin" && p.value?.value === "store",
        )
      ) {
        const fields = new Map<string, Node>(
          n.properties.map((p: Node) => [keyOf(p), p.value]),
        );
        const type = fields.get("type")?.value;
        const target = fields.get("path");
        const value = fields.get("value");
        if (type === "merge" && value)
          merge(resolve(value), target ? literalPath(resolve(target)) : "");
        else if (target && ["set", "insert", "move", "remove"].includes(type))
          writes.add(literalPath(resolve(target)) || "*");
        else writes.add("*");
      }
      if (
        n.type === "ReturnStatement" &&
        n.argument?.type === "Identifier" &&
        !values.has(n.argument.name)
      )
        writes.add("*");
      if (n.type !== "CallExpression") return;
      const c = n.callee;
      if (c.type === "MemberExpression" && stores.has(c.object.name)) {
        write(keyOf(c), n.arguments);
        return;
      }
      const helper =
        c.object?.type === "ThisExpression"
          ? methods.get(keyOf(c) ?? "")
          : functions.get(c.name);
      if (helper)
        inspect(
          helper,
          n.arguments.map(resolve),
          n.arguments.map((a: Node) => path(a, names)),
        );
      else if (
        parent?.type === "ReturnStatement" ||
        parent?.type === "SpreadElement" ||
        parent?.type === "ArrayExpression" ||
        n === f.body
      ) {
        // External helpers returning arbitrary effects have no local summary.
        if (!c.object || c.object.type === "ThisExpression") writes.add("*");
      }
    });
    stack.delete(f);
  }
  inspect(fn, [], [undefined, ""]);
  return { reads: [...reads].sort(), writes: [...writes].sort() };
}
