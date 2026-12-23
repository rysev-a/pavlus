import type { Expr, Node, Part, TemplateAst } from "../template/ast.ts";
import { parse } from "../template/parser.ts";

// A shape is shared by the root collection, its loop aliases and all reads
// of the same path. Finalize generic constraints after visiting every branch.
type Shape = {
  fields: Map<string, Shape>;
  item?: Shape;
  alias?: string;
  text?: boolean;
  payload?: boolean;
  parameter?: string;
};
const shape = (): Shape => ({ fields: new Map() });
function field(parent: Shape, key: string) {
  let child = parent.fields.get(key);
  if (!child) parent.fields.set(key, (child = shape()));
  return child;
}
function inPayload(s: Shape): boolean {
  return (
    !!s.payload ||
    !!(s.item && inPayload(s.item)) ||
    [...s.fields.values()].some(inPayload)
  );
}
function describe(s: Shape): string {
  const constraints: string[] = [];
  if (s.text) constraints.push("TextValue");
  if (s.item) constraints.push(`ReadonlyArray<${describe(s.item)}>`);
  if (s.fields.size) {
    const fields = Array.from(
      s.fields,
      ([key, value]) => `${quote(key)}: ${describe(value)}`,
    );
    constraints.push(`{ ${fields.join("; ")} }`);
  }
  return constraints.join(" & ") || "unknown";
}

// In a handler, project payload types from its specialized Props. The
// backwards-compatible TemplateMessages map uses the default TemplateState.
type Ref = { value: string; type: (props?: string) => string; shape: Shape };
type Binding = { event: string; args: Ref[] };

function payload(args: Ref[], render: (r: Ref) => string) {
  return args.length === 1
    ? render(args[0])
    : "[" + args.map(render).join(", ") + "]";
}

const domAliases = new Map([
  ["click", "Click"],
  ["input", "Input"],
  ["change", "Change"],
]);

function domType({ event, args }: Binding, props: string) {
  const name = domAliases.get(event);
  const data = args.length ? payload(args, (r) => r.type(props)) : undefined;
  if (name) return data ? `${name}<${data}>` : name;
  return `DomMessage<${quote(event)}${data ? ", " + data : ""}>`;
}

const quote = JSON.stringify;
const access = (key: string) =>
  /^[a-zA-Z_$][\w$]*$/.test(key) ? "." + key : "[" + quote(key) + "]";

/** Generate a declaration and source-mapped check expressions from the same AST as render/diff. */
export function templateTypes(source: string | TemplateAst, contract?: string) {
  const ast = typeof source === "string" ? parse(source) : source;
  const root = shape();
  const messages = new Map<string, Binding[]>();
  const checks: { line: number; code: string }[] = [];
  function walk(nodes: Node[], locals: Map<string, Ref>) {
    function ref(e: Expr, scope = locals): Ref {
      if (e.k === "lit") {
        const literal = quote(e.value) ?? "undefined";
        return { value: literal, type: () => literal, shape: shape() };
      }
      if (e.k === "id") {
        const local = scope.get(e.name);
        if (local) return local;
        const data = field(root, e.name);
        return {
          value: "state" + access(e.name),
          type: (props) =>
            props && data.parameter
              ? data.parameter
              : (props ?? "TemplateState") + "[" + quote(e.name) + "]",
          shape: data,
        };
      }
      const obj = ref(e.obj, scope);
      const member = (property: string): Ref => ({
        value: obj.value + "!" + access(property),
        type: (props) => `NonNullable<${obj.type(props)}>[${quote(property)}]`,
        shape: field(obj.shape, property),
      });
      if (e.k === "member") return member(e.prop);
      if (e.index.k === "lit" && typeof e.index.value === "string")
        return member(e.index.value);
      const index = ref(e.index, scope);
      const item = (obj.shape.item ??= shape());
      return {
        value: obj.value + "![" + index.value + "]",
        type: (props) =>
          props && item.parameter
            ? item.parameter
            : `NonNullable<${obj.type(props)}>[${index.type(props)}]`,
        shape: item,
      };
    }
    for (const n of nodes) {
      const line = "line" in n ? n.line : n.pos.line;
      const check = (code: string, at = line) =>
        checks.push({ line: at, code: code + ";" });
      const read = (e: Expr | null, at = line) => {
        if (e) check("void " + ref(e).value, at);
      };
      const parts = (ps: Part[] | null, text = true) =>
        ps?.forEach((p) => {
          if (typeof p === "string") return;
          const part = ref(p);
          if (text) part.shape.text = true;
          check(
            text
              ? "void (" + part.value + " satisfies Pavlus.TextValue)"
              : "void " + part.value,
          );
        });
      switch (n.type) {
        case "text":
          parts(n.parts);
          break;
        case "element":
          n.toggles.forEach((t) => read(t.test));
          n.attrs.forEach((a) => parts(a.value, a.value?.length !== 1));
          for (const event of n.events) {
            const args = event.args.map((e) => ref(e));
            for (const arg of args) arg.shape.payload = true;
            let bindings = messages.get(event.msg);
            if (!bindings) messages.set(event.msg, (bindings = []));
            bindings.push({ event: event.name, args });
            const values = [
              quote(event.msg),
              quote(event.name),
              ...args.map((arg) => arg.value),
            ];
            check(
              `handlers${access(event.msg)}(binding(${values.join(", ")}))`,
            );
          }
          walk(n.children, locals);
          break;
        case "if":
          if (n.match) read(n.match);
          for (const b of n.branches) {
            read(b.test, b.line);
            walk(b.children, locals);
          }
          break;
        case "for": {
          const list = ref(n.of);
          check(
            `void (${list.value} satisfies readonly unknown[] | null | undefined)`,
          );
          const inner = new Map(locals);
          const item = (list.shape.item ??= shape());
          item.alias ??= n.item;
          inner.set(n.item, {
            value: list.value + "![0]!",
            type: (props) =>
              props && item.parameter
                ? item.parameter
                : `NonNullable<${list.type(props)}>[number]`,
            shape: item,
          });
          if (n.index)
            inner.set(n.index, {
              value: "(0 as number)",
              type: () => "number",
              shape: shape(),
            });
          if (n.key) check("void " + ref(n.key, inner).value);
          walk(n.children, inner);
          break;
        }
        case "embed": {
          read(n.key);
          read(n.dynamic);
          const props = n.props.map((prop) => {
            if ("spread" in prop) return "..." + ref(prop.spread).value;
            const value = prop.value;
            const data =
              value === null
                ? "true"
                : value.length === 1 && typeof value[0] !== "string"
                  ? ref(value[0]).value
                  : value
                      .map((p) => {
                        if (typeof p === "string") return quote(p);
                        const part = ref(p);
                        part.shape.text = true;
                        return `String(${part.value} satisfies Pavlus.TextValue)`;
                      })
                      .join(" + ") || '""';
            return quote(prop.name) + ": " + data;
          });
          const child = ast.imports.findIndex((i) => i.local === n.component);
          const object = "{ " + props.join(", ") + " }";
          check(
            child === -1
              ? "void (" + object + ")"
              : "child" + child + ".render(" + object + ")",
          );
          break;
        }
      }
    }
  }
  walk(ast.nodes, new Map());
  const declaration = emitTypes(root, messages, contract);
  return { declaration, checks, imports: ast.imports };
}

function emitTypes(
  root: Shape,
  messages: Map<string, Binding[]>,
  contract?: string,
) {
  const aliases: string[] = [];
  const params: string[] = [];
  const names = new Set<string>();
  const props: string[] = [];
  const overrides: string[] = [];
  for (const [key, data] of root.fields) {
    const field = quote(key);
    const item = data.item ?? data;
    // A supplied model already describes display-only fields. Keep generic
    // arguments for data passed to handlers so unrelated lists stay private.
    if (
      contract ? inPayload(data) : data.item || data.fields.size || data.payload
    ) {
      const label = item.alias ?? key;
      const base = "T" + label[0].toUpperCase() + label.slice(1);
      let name = base;
      for (let i = 2; names.has(name); i++) name = base + i;
      names.add(name);
      item.parameter = name;
      const constraint = name + "Shape";
      aliases.push(`type ${constraint} = ${describe(item)};`);
      const model = `TemplateState[${field}]`;
      const modelArg = data.item ? `NonNullable<${model}>[number]` : model;
      params.push(
        `${name} extends ${constraint} = ${contract ? modelArg : constraint}`,
      );
      let value = name;
      if (data.item) {
        const list = `ReadonlyArray<${name}>`;
        value = contract
          ? `${model} extends unknown[] ? ${name}[] : ${list}`
          : list;
      }
      props.push(`  ${field}: ${value};`);
      overrides.push(field);
    } else if (!contract)
      props.push("  " + field + ": " + describe(data) + ";");
  }
  const generics = (values: string[]) =>
    values.length > 1
      ? "<\n  " + values.join(",\n  ") + ",\n>"
      : values.length
        ? "<" + values[0] + ">"
        : "";
  const propsType = names.size
    ? "Props<" + [...names].join(", ") + ">"
    : "Props";
  const model = contract ? "import(" + quote(contract) + ").State" : "Props";
  const base =
    contract && overrides.length
      ? "Omit<TemplateState, " + overrides.join(" | ") + "> & "
      : "";
  const handlers: string[] = [];
  const payloads: string[] = [];
  for (const [id, bindings] of messages) {
    const events = [
      ...new Set(bindings.map((binding) => domType(binding, propsType))),
    ];
    const event =
      events.length === 1 ? events[0] : "(" + events.join(" | ") + ")";
    const types = [
      ...new Set(
        bindings.map(({ args }) =>
          args.length ? payload(args, (r) => r.type()) : "void",
        ),
      ),
    ].join(" | ");
    handlers.push(
      `  ${quote(id)}: (message: ${event} & { id: ${quote(id)} }, state: S) => Effect[];`,
    );
    payloads.push(`  ${quote(id)}: ${types};`);
  }
  return [
    "// Generated by pavlus types. Edit the template or its contract.",
    'import type { Change, Click, DomMessage, Effect, Handlers as MessageHandlers, Input, TextValue, View } from "@pavlus/client";',
    ...aliases,
    ...(contract && !overrides.length
      ? ["export type Props = TemplateState;"]
      : [
          "export type Props" + generics(params) + " = " + base + "{",
          ...props,
          "};",
        ]),
    "export type Handlers" + generics([...params, "S = " + propsType]) + " = {",
    ...handlers,
    "};",
    "export type TemplateState = " + model + ";",
    "export type TemplateMessages = {",
    ...payloads,
    "};",
    "export type TemplateHandlers<S = TemplateState, E extends Effect = Effect> = MessageHandlers<TemplateMessages, S, E>;",
    'export declare const render: View<TemplateState>["render"];',
    'export declare const diff: View<TemplateState>["diff"];',
    'export declare const meta: NonNullable<View<TemplateState>["meta"]>;',
    "export declare const template: View<TemplateState>;",
    "export default template;",
    "",
  ].join("\n");
}
