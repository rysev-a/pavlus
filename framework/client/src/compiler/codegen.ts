import type { Node, TemplateAst } from "../template/ast.ts";
import { FieldPlan } from "./fields.ts";
import { DiffEmitter } from "./emit/diff.ts";
import { type Ctx, json } from "./emit/shared.ts";

/** Writes the whole module: `meta`, `render` and `diff`. */
class Codegen extends DiffEmitter {
  generate(ast: TemplateAst, writes?: readonly string[]): string {
    // The embeds the template declares: instance name → the node id scope the
    // child renders under (its `"/" + nid`), so a parent can enrich the
    // effects of a child that paints itself. The first nid wins: a name used
    // twice (a loop) shares one children entry. An embed inside a `for`
    // renders per iteration: its scope starts with "#", the place where the
    // iteration's key goes (a keyed child's boundary puts its message key
    // there when scoping the patches of a self-paint).
    const embeds = new Map<string, string>();
    let outlet: number | false = false;
    let passive = true;
    const walk = (nodes: Node[], looped = false): void => {
      for (const n of nodes) {
        if (n.type === "element" && n.events.length) passive = false;
        if (n.type === "outlet") outlet = outlet || n.nid;
        else if (n.type === "embed") {
          const scope = `${looped ? "#" : ""}/${n.nid}`;
          if (!embeds.has(n.name)) embeds.set(n.name, scope);
        } else if (n.type === "element" || n.type === "for")
          walk(n.children, looped || n.type === "for");
        else if (n.type === "if")
          n.branches.forEach((b) => walk(b.children, looped));
      }
    };
    walk(ast.nodes);

    if (writes?.length) {
      const plan = new FieldPlan(ast.nodes, writes);
      if (Object.keys(plan.bits).length) {
        const table = this.name("writeFields");
        this.fields = plan;
        this.maskName = this.name("bindings");
        this.w.line(`const ${table} = ${json(plan.bits)};`);
        this.fieldTable = table;
      }
    }
    const renderCtx: Ctx = {
      scope: new Map(),
      suffix: "idSuffix",
      prefix: "messagePrefix",
      roots: { prev: "state", next: "state" },
    };
    // Independently painted children require their enclosing component scope.
    const positional = !embeds.size && outlet === false;
    const diffCtx: Ctx = {
      ...renderCtx,
      path: positional ? [] : undefined,
      offset: "0",
      roots: { prev: "prev", next: "next" },
    };

    this.w.line(
      `const meta = { ${positional ? `positional: true, passive: ${passive}, ` : ""}embeds: ${json(Object.fromEntries(embeds))}, outlet: ${outlet === false ? "false" : outlet} };`,
    );
    this.w.line("");
    this.w.line("/** The template for a state, as virtual nodes. Pure. */");
    this.w.block(
      `function render(state, idSuffix = "", messagePrefix = "", env)`,
      () =>
        this.scoped(() => {
          this.w.line("const nodes = [];");
          this.renderNodes(ast.nodes, renderCtx, "nodes");
          this.w.line("return nodes;");
        }),
    );
    this.w.line("");
    this.w.line(
      "/** The DOM patches that turn the template of `prev` into that of `next`. Pure. */",
    );
    this.w.block(
      `function diff(prev, next, idSuffix = "", messagePrefix = "", env)`,
      () =>
        this.scoped(() => {
          this.w.line("const patches = [];");
          this.w.line("if (prev === next) return patches;");
          this.w.line(
            "const changes = Array.isArray(idSuffix) ? idSuffix : null;",
          );
          this.w.line('if (changes) idSuffix = "";');
          if (this.fields)
            this.w.line(
              `const ${this.maskName} = ${this.h("bindingMask")}(changes, ${this.fieldTable}, prev);`,
            );
          this.diffNodes(ast.nodes, diffCtx, null);
          this.w.line("return patches;");
        }),
    );
    return this.w.lines.join("\n");
  }
}

export interface Generated {
  /** `const meta`, `render` and `diff`, without imports or exports. */
  code: string;
  /** Runtime helpers the code refers to, sorted. */
  helpers: string[];
}

/** Generates readable JS for the template: indented, commented, named after it. */
export function generate(
  ast: TemplateAst,
  production = false,
  writes?: readonly string[],
): Generated {
  const gen = new Codegen(ast, production);
  const code = gen.generate(ast, writes);
  return { code, helpers: [...gen.helpers].sort() };
}
