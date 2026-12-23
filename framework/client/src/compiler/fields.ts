import type { Expr, Node, Part } from "../template/ast.ts";
import { listDeps, nodeDeps } from "./analyze.ts";

// Paths crossing a computed index depend on both the collection and the index.
function collect(expr: Expr, out: Set<string>, suffix = ""): void {
  if (expr.k === "id") out.add(expr.name + suffix);
  if (expr.k === "member") collect(expr.obj, out, "." + expr.prop + suffix);
  if (expr.k === "index") {
    collect(expr.obj, out);
    collect(expr.index, out);
  }
}

function reads(parts: readonly Part[], out = new Set<string>()) {
  for (const part of parts) if (typeof part !== "string") collect(part, out);
  return out;
}

// Assign bits only to paths the application can write. Unknown writes always
// take the original snapshot path. A wildcard can address any template root.
export class FieldPlan {
  readonly bits: Record<string, number> = Object.create(null);
  private readonly cache = new Map<Node, number>();
  constructor(nodes: Node[], writes: readonly string[]) {
    const roots = listDeps(nodes);
    const paths = new Set(writes);
    if (paths.has("*")) for (const root of roots) paths.add(root);
    let bit = 0;
    for (const field of paths) {
      if (bit === 31) break;
      if (
        /^[a-zA-Z_$][\w$]*(\.[a-zA-Z_$][\w$]*)*$/.test(field) &&
        field !== "__proto__"
      )
        this.bits[field] = 1 << bit++;
    }
  }

  private mask(paths: Set<string>) {
    let result = 0;
    for (const [write, bit] of Object.entries(this.bits))
      for (const path of paths)
        if (
          !path ||
          write === path ||
          write.startsWith(path + ".") ||
          path.startsWith(write + ".")
        ) {
          result |= bit;
          break;
        }
    return result;
  }

  parts(parts: readonly Part[]) {
    return this.mask(reads(parts));
  }

  node(n: Node): number {
    const cached = this.cache.get(n);
    if (cached !== undefined) return cached;
    let mask = 0;
    if (n.type === "element") {
      for (const a of n.attrs) mask |= this.parts(a.value ?? []);
      for (const t of n.toggles) mask |= this.parts([t.test]);
      for (const e of n.events) mask |= this.parts(e.args);
      for (const child of n.children) mask |= this.node(child);
    } else if (n.type === "text") mask = this.parts(n.parts);
    else if (n.type === "if") {
      if (n.match) mask |= this.parts([n.match]);
      for (const branch of n.branches) {
        if (branch.test) mask |= this.parts([branch.test]);
        for (const child of branch.children) mask |= this.node(child);
      }
    } else {
      // Loops reconcile their own locals. Embedded views own their own paths.
      mask = this.mask(nodeDeps(n));
    }
    this.cache.set(n, mask);
    return mask;
  }
}
