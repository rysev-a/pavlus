import type {
  ElementNode,
  EmbedNode,
  ForNode,
  IfNode,
  Node,
  OutletNode,
} from "../../template/ast.ts";
import type { FieldPlan } from "../fields.ts";
import { listDeps, nodeDeps } from "../analyze.ts";
import { childList, elementInfo } from "./element-info.ts";
import { RenderEmitter } from "./render.ts";
import {
  branchIndex,
  branchTests,
  type Ctx,
  camel,
  cap,
  json,
  type Side,
} from "./shared.ts";

/**
 * Emits the body of `diff`: the patches between two states. A new child or
 * branch is rendered with the layer below (`RenderEmitter`).
 */
export class DiffEmitter extends RenderEmitter {
  protected fields?: FieldPlan;
  protected maskName = "";
  protected fieldTable = "";
  private enclosingMask?: number;

  private guarded(mask: number | undefined, emit: () => void) {
    if (mask === undefined || mask === this.enclosingMask) return emit();
    const outer = this.enclosingMask;
    this.enclosingMask = mask;
    const body = this.scoped(() => this.capture(1, emit));
    this.enclosingMask = outer;
    if (!body.length) return;
    const condition = mask
      ? `(${this.maskName} & ${mask}) !== 0`
      : `${this.maskName} === -1`;
    this.w.line(`if (${condition}) {`);
    this.w.raw(body);
    this.w.line("}");
  }

  protected diffEmbed(n: EmbedNode, ctx: Ctx): void {
    const suffix = this.childSuffix(n, ctx);
    const prefix = this.childPrefix(n, ctx);
    const propsPrev = this.propsJs(n, ctx, "prev");
    const propsNext = this.propsJs(n, ctx, "next");
    const env = this.childEnvJs(n, ctx);
    // Another key is another instance: remount the embed wholesale (its
    // kept nodes' events would otherwise still address the previous key)
    let keyChanged: string | null = null;
    if (n.key) {
      const kPrev = this.name(`prev${cap(n.name)}Key`);
      const kNext = this.name(`next${cap(n.name)}Key`);
      this.w.line(`const ${kPrev} = String(${this.expr(n.key, ctx, "prev")});`);
      this.w.line(`const ${kNext} = String(${this.expr(n.key, ctx, "next")});`);
      keyChanged = `${kPrev} !== ${kNext}`;
    }
    const S = this.id(n.nid, "s", ctx);
    const E = this.id(n.nid, "e", ctx);
    if (n.component) {
      if (keyChanged) {
        this.w.block(`if (${keyChanged})`, () => {
          this.w.line(`patches.push({ op: "clear", from: ${S}, to: ${E} });`);
          this.w.call(
            `patches.push({ op: "insert", before: ${E}, nodes: ${n.component}.render(`,
            [propsNext, suffix, prefix, env],
            ") });",
          );
        });
        this.w.line("else {");
        this.w.indent(() => {
          this.w.call(
            `patches.push(...${n.component}.diff(`,
            [propsPrev, propsNext, suffix, prefix, env],
            "))" + ";",
          );
        });
        this.w.line("}");
      } else {
        this.w.call(
          `patches.push(...${n.component}.diff(`,
          [propsPrev, propsNext, suffix, prefix, env],
          "))" + ";",
        );
      }
      return;
    }
    const prevView = this.name(`prev${cap(n.name)}View`);
    const nextView = this.name(`next${cap(n.name)}View`);
    this.w.line(
      `const ${prevView} = ${this.h("asView")}(${this.expr(n.dynamic!, ctx, "prev")});`,
    );
    this.w.line(
      `const ${nextView} = ${this.h("asView")}(${this.expr(n.dynamic!, ctx, "next")});`,
    );
    const replace = keyChanged
      ? `${prevView} !== ${nextView} || ${keyChanged}`
      : `${prevView} !== ${nextView}`;
    this.w.line(`if (${replace}) {`);
    this.w.indent(() => {
      this.w.line(
        "// another view (or key) means another instance: replace, never diff across",
      );
      this.w.line(
        `if (${prevView}) patches.push({ op: "clear", from: ${S}, to: ${E} });`,
      );
      this.w.block(`if (${nextView})`, () => {
        this.w.call(
          `patches.push({ op: "insert", before: ${E}, nodes: ${nextView}.render(`,
          [propsNext, suffix, prefix, env],
          ") });",
        );
      });
    });
    this.w.line(`} else if (${nextView}) {`);
    this.w.indent(() => {
      this.w.call(
        `patches.push(...${nextView}.diff(`,
        [propsPrev, propsNext, suffix, prefix, env],
        "))" + ";",
      );
    });
    this.w.line("}");
  }

  protected diffOutlet(n: OutletNode, ctx: Ctx): void {
    const prevMatch = this.name("prevOutlet");
    const nextMatch = this.name("nextOutlet");
    const S = this.id(n.nid, "s", ctx);
    const E = this.id(n.nid, "e", ctx);
    const resolve = this.h("resolveOutlet");
    this.w.line(`const ${prevMatch} = ${resolve}(env, ${ctx.roots.prev});`);
    this.w.line(`const ${nextMatch} = ${resolve}(env, ${ctx.roots.next});`);
    this.w.line(
      `if (${prevMatch}?.view !== ${nextMatch}?.view || ${prevMatch}?.name !== ${nextMatch}?.name) {`,
    );
    this.w.indent(() => {
      this.w.line("// another page: replace what is between the markers");
      this.w.line(
        `if (${prevMatch}) patches.push({ op: "clear", from: ${S}, to: ${E} });`,
      );
      this.w.block(`if (${nextMatch})`, () => {
        this.w.call(
          `patches.push({ op: "insert", before: ${E}, nodes: ${nextMatch}.view.render(`,
          this.outletArgs(nextMatch, n, ctx),
          ") });",
        );
      });
    });
    this.w.line(`} else if (${nextMatch}) {`);
    this.w.indent(() => {
      this.w.call(
        `patches.push(...${nextMatch}.view.diff(`,
        [`${prevMatch}.state`, ...this.outletArgs(nextMatch, n, ctx)],
        "));",
      );
    });
    this.w.line("}");
  }

  private position(ctx: Ctx, extra = "", key = "at"): string {
    if (!ctx.path) return "";
    return `${key}: [${[...ctx.path, (ctx.offset ?? "0") + extra].join(", ")}], `;
  }

  private branchWidth(n: IfNode, ctx: Ctx, side: Side, selected?: string) {
    const widths = n.branches.map((b) => this.width(b.children, ctx, side));
    if (
      n.match &&
      (selected || !n.branches.at(-1)?.test) &&
      widths.every((size) => size === widths[0])
    )
      return widths[0];
    // On replacement we already know the old branch. A later sibling may
    // need the new width even when this node's own diff was skipped.
    const subject = n.match && !selected ? this.name("matchValue") : undefined;
    const tests =
      n.match && selected
        ? n.branches.map((b, i) => (b.test ? `${selected} === ${i}` : null))
        : branchTests(n, (e) => this.expr(e, ctx, side), subject);
    const size = tests.reduceRight<string>(
      (rest, test, i) =>
        test ? `(${test} ? ${widths[i]} : ${rest})` : widths[i],
      "0",
    );
    return subject
      ? `((${subject}) => ${size})(${this.expr(n.match!, ctx, side)})`
      : size;
  }

  private width(nodes: Node[], ctx: Ctx, side: Side): string {
    let count = 0;
    const terms: string[] = [];
    for (const n of nodes) {
      if (n.type === "if") {
        count += 2; // existing branch anchors
        terms.push(this.branchWidth(n, ctx, side));
      } else if (n.type === "for") {
        count++; // nonexclusive loop end
        const list = `((${this.expr(n.of, ctx, side)}) || [])`;
        terms.push(
          this.variable(n)
            ? `${this.offsets(n, ctx, side, list)}.at(-1)`
            : `${list}.length * ${this.rowWidth(n)}`,
        );
      } else count++;
    }
    return [String(count), ...terms].join(" + ");
  }

  private variable(n: ForNode) {
    return n.children.some((c) => c.type === "if" || c.type === "for");
  }

  private offsets(n: ForNode, ctx: Ctx, side: Side, list: string) {
    return this.scoped(() => {
      const item = this.name(n.item),
        index = this.name(n.index ?? n.item + "Index");
      const inner = this.bind(
        ctx,
        n,
        { prev: item, next: item },
        { prev: index, next: index },
        ctx.suffix,
      );
      const markers = this.rowWidth(n) - n.children.length;
      return `${this.h("rowOffsets")}(${list}, (${item}, ${index}) => ${markers} + ${this.width(n.children, inner, side)})`;
    });
  }

  private rowWidth(n: ForNode) {
    const { start, end } = this.rowBounds(n);
    return n.children.length + Number(!start) + Number(!end);
  }

  protected diffNodes(
    nodes: Node[],
    ctx: Ctx,
    parentDeps: Set<string> | null,
  ): void {
    for (const [i, n] of nodes.entries()) {
      if (!ctx.path) this.diffNode(n, ctx, parentDeps);
      else {
        const offset =
          (ctx.offset === "0" ? "" : ctx.offset + " + ") +
          this.width(nodes.slice(0, i), ctx, "next");
        this.diffNode(n, { ...ctx, offset }, parentDeps);
      }
    }
  }

  /** True when any dependency differs between the two sides. */
  protected changed(deps: Set<string>, ctx: Ctx): string {
    if (deps.has("")) return "true";
    return [...deps]
      .map((d) => {
        const local = ctx.scope.get(d);
        return local
          ? `${local.prev} !== ${local.next}`
          : `${ctx.roots.prev}.${d} !== ${ctx.roots.next}.${d}`;
      })
      .join(" || ");
  }

  protected diffNode(
    n: Node,
    ctx: Ctx,
    parentDeps: Set<string> | null,
    listParent?: string,
  ): void {
    const mask = ctx.scope.size ? undefined : this.fields?.node(n);
    this.guarded(mask, () => this.diffBody(n, ctx, parentDeps, listParent));
  }

  private diffBody(
    n: Node,
    ctx: Ctx,
    parentDeps: Set<string> | null,
    listParent?: string,
  ) {
    const deps = nodeDeps(n);
    if (deps.size === 0) return; // static: nothing can change
    // "" (from an outlet below) means: may change whenever anything does.
    const always = deps.has("");
    // Same dependencies as the parent: the parent's check already covers it.
    const redundant =
      parentDeps !== null &&
      (always
        ? parentDeps.has("")
        : parentDeps.size === deps.size &&
          [...deps].every((d) => parentDeps.has(d)));
    const write = () =>
      this.capture(redundant ? 0 : 1, () => {
        switch (n.type) {
          case "text":
            return this.diffText(n, ctx);
          case "element":
            return this.diffElement(n, ctx, deps);
          case "if":
            return this.diffIf(n, ctx, deps);
          case "for":
            return this.diffFor(n, ctx, listParent);
          case "embed":
            return this.diffEmbed(n, ctx);
          case "outlet":
            return this.diffOutlet(n, ctx);
        }
      });
    const body = redundant ? write() : this.scoped(write);
    if (!body.length) return;
    if (redundant) {
      this.note(n);
      this.w.raw(body);
      return;
    }
    this.note(
      n,
      ` (reads: ${always ? "the route and the routed child" : [...deps].join(", ")})`,
    );
    // A matched mask already selected this subtree. Avoid probing unrelated
    // state roots in the ordinary reference guard. Lists retain their check.
    const selected =
      this.fields &&
      !ctx.scope.size &&
      (n.type === "text" || n.type === "element" || n.type === "if")
        ? `${this.maskName} !== -1 || `
        : "";
    this.w.line(`if (${selected}${this.changed(deps, ctx)}) {`);
    this.w.raw(body);
    this.w.line("}");
  }

  protected diffText(n: Extract<Node, { type: "text" }>, ctx: Ctx): void {
    const prevText = this.name("prevText");
    const nextText = this.name("nextText");
    this.w.line(`const ${prevText} = ${this.parts(n.parts, ctx, "prev")};`);
    this.w.line(`const ${nextText} = ${this.parts(n.parts, ctx, "next")};`);
    this.w.line(
      `if (${prevText} !== ${nextText}) patches.push({ op: "text", ${this.position(ctx)}id: ${this.id(n.nid, "", ctx)}, text: ${nextText} });`,
    );
  }

  protected diffElement(el: ElementNode, ctx: Ctx, deps: Set<string>): void {
    const info = elementInfo(el);
    const id = this.id(el.nid, "", ctx);

    const attribute = (
      name: string,
      prevValue: string,
      nextValue: string,
    ): void => {
      const prevName = this.name(`prev${cap(camel(name))}`);
      const nextName = this.name(`next${cap(camel(name))}`);
      this.w.line(`const ${prevName} = ${prevValue};`);
      this.w.line(`const ${nextName} = ${nextValue};`);
      this.w.block(`if (${prevName} !== ${nextName})`, () => {
        this.w.line(`patches.push(${nextName} === null`);
        this.w.indent(() => {
          this.w.line(
            `? { op: "rmAttr", ${this.position(ctx)}id: ${id}, name: ${json(name)} }`,
          );
          this.w.line(
            `: { op: "attr", ${this.position(ctx)}id: ${id}, name: ${json(name)}, value: ${nextName} });`,
          );
        });
      });
    };
    const plan = ctx.scope.size ? undefined : this.fields;
    for (const a of info.dynAttrs) {
      this.guarded(plan?.parts(a.value ?? []), () => {
        attribute(
          a.name,
          this.attrValue(a, ctx, "prev"),
          this.attrValue(a, ctx, "next"),
        );
      });
    }
    if (info.classDynamic) {
      this.guarded(
        plan?.parts([
          ...(info.classAttr?.value ?? []),
          ...el.toggles.map((t) => t.test),
        ]),
        () => {
          attribute(
            "class",
            this.classValue(el, info, ctx, "prev"),
            this.classValue(el, info, ctx, "next"),
          );
        },
      );
    }

    for (const ev of info.dynEvents) {
      this.guarded(plan?.parts(ev.args), () => {
        const prevName = this.name(`prev${cap(camel(ev.name))}Payload`);
        const nextName = this.name(`next${cap(camel(ev.name))}Payload`);
        this.w.line(`const ${prevName} = ${this.payload(ev, ctx, "prev")};`);
        this.w.line(`const ${nextName} = ${this.payload(ev, ctx, "next")};`);
        const same =
          ev.args.length === 1
            ? `${prevName} === ${nextName}`
            : `${this.h("sameValues")}(${prevName}, ${nextName})`;
        this.w.block(`if (!(${same}))`, () => {
          this.w.line(
            `patches.push({ op: "handler", ${this.position(ctx)}id: ${id}, event: ${json(ev.name)}, msg: ${this.eventMsg(ev, nextName, ctx)} });`,
          );
        });
      });
    }

    const list = childList(el);
    const childCtx = {
      ...ctx,
      path: ctx.path && [...ctx.path, ctx.offset!],
      offset: "0",
    };
    if (list) this.diffNode(list, childCtx, deps, id);
    else this.diffNodes(el.children, childCtx, deps);
  }

  protected diffIf(n: IfNode, ctx: Ctx, deps: Set<string>): void {
    const prevBranch = this.name("prevBranch");
    const nextBranch = this.name("nextBranch");
    const select = (side: Side) => branchIndex(this.conditions(n, ctx, side));
    const S = this.id(n.nid, "s", ctx);
    const E = this.id(n.nid, "e", ctx);
    // Diffs inside each branch, written at the depth of `else { if { ... } }`.
    const inside = n.branches.map((b) =>
      this.scoped(() =>
        this.capture(2, () =>
          this.diffNodes(
            b.children,
            { ...ctx, offset: ctx.offset + " + 1" },
            deps,
          ),
        ),
      ),
    );

    this.w.line(`const ${prevBranch} = ${select("prev")};`);
    this.w.line(`const ${nextBranch} = ${select("next")};`);
    this.w.line(`if (${prevBranch} !== ${nextBranch}) {`);
    this.w.indent(() => {
      this.w.line("// another branch: replace what is between the markers");
      const end = ctx.path
        ? this.position(
            ctx,
            " + 2 + " + this.branchWidth(n, ctx, "prev", prevBranch) + " - 1",
            "end",
          )
        : "";
      this.w.line(
        `if (${prevBranch} !== -1) patches.push({ op: "clear", ${this.position(ctx)}${end}from: ${S}, to: ${E} });`,
      );
      this.w.block(`if (${nextBranch} !== -1)`, () =>
        this.scoped(() => {
          const branchNodes = this.name("branchNodes");
          this.w.line(`const ${branchNodes} = [];`);
          this.w.chain(
            n.branches.map((b, i) => ({
              test: `${nextBranch} === ${i}`,
              body: () =>
                this.scoped(() =>
                  this.renderNodes(b.children, ctx, branchNodes),
                ),
            })),
          );
          this.w.line(
            `patches.push({ op: "insert", ${this.position(ctx, " + 1")}before: ${E}, nodes: ${branchNodes} });`,
          );
        }),
      );
    });
    if (inside.some((lines) => lines.length)) {
      this.w.line("} else {");
      this.w.indent(() => {
        this.w.line("// the same branch: diff inside it");
        inside.forEach((lines, i) => {
          if (!lines.length) return;
          this.w.line(`if (${nextBranch} === ${i}) {`);
          this.w.raw(lines);
          this.w.line("}");
        });
      });
    }
    this.w.line("}");
  }

  protected diffFor(n: ForNode, ctx: Ctx, parent?: string): void {
    const Item = cap(n.item);
    const prevList = this.name(`prev${Item}List`);
    const nextList = this.name(`next${Item}List`);
    this.w.line(`const ${prevList} = (${this.expr(n.of, ctx, "prev")}) || [];`);
    this.w.line(`const ${nextList} = (${this.expr(n.of, ctx, "next")}) || [];`);
    const reconcile = () =>
      this.reconcileRows(n, ctx, prevList, nextList, parent);
    // Discarding an entire list needs no row identities. Keep the normal
    // validation path in development and keep diffing any siblings.
    if (!parent || !this.production) return reconcile();
    this.w.chain([
      {
        test: `${nextList}.length === 0`,
        body: () => {
          this.w.line(
            `if (${prevList}.length) patches.push({ op: "clearChildren", ${ctx.path ? `at: [${ctx.path.join(", ")}], ` : ""}id: ${parent} });`,
          );
        },
      },
      { test: null, body: reconcile },
    ]);
  }

  private reconcileRows(
    n: ForNode,
    ctx: Ctx,
    prevList: string,
    nextList: string,
    parent?: string,
  ): void {
    const Item = cap(n.item);
    const prevKeys = this.name(`prev${Item}Keys`);
    const nextKeys = this.name(`next${Item}Keys`);
    const startId = this.name(`${n.item}StartId`);
    const { start, end } = this.rowBounds(n);
    const endId =
      start && start === end ? startId : this.name(`${n.item}EndId`);

    // `(item, index) => String(key)` for one side.
    const keyFn = (side: Side): string =>
      this.scoped(() => {
        const item = this.name(n.item);
        const index = this.name(n.index ?? `${n.item}Index`);
        const inner = this.bind(
          ctx,
          n,
          { prev: item, next: item },
          { prev: index, next: index },
          ctx.suffix,
        );
        const key = n.key ? this.expr(n.key, inner, side) : index;
        return `(${item}, ${index}) => String(${key})`;
      });
    const prevKeyFn = keyFn("prev");
    const nextKeyFn = keyFn("next");

    const endTarget = parent ?? this.id(n.nid, "e", ctx);
    const at = parent ? this.name("at") : undefined;
    const placement = at ? `...${at}(beforeId)` : "before: beforeId";
    const itemNodes = this.name(`${n.item}Nodes`);
    const append = this.name(`append${Item}`);
    // Share row generation between single inserts and an initial fill.
    const insertBody = this.scoped(() =>
      this.capture(1, () => {
        const item = this.name(n.item);
        const key = this.name(`${n.item}Key`);
        const suffix = this.name(`${n.item}Suffix`);
        const insertCtx = this.bind(
          ctx,
          n,
          { prev: item, next: item },
          { prev: "index", next: "index" },
          suffix,
        );
        this.w.line(`const ${item} = ${nextList}[index];`);
        this.w.line(`const ${key} = ${nextKeys}[index];`);
        this.w.line(`const ${suffix} = ${ctx.suffix} + "#" + ${key};`);
        this.renderRow(n, insertCtx, itemNodes);
      }),
    );

    // Capture the outer index before a nested common() shadows nextIndex.
    const rowIndex = ctx.path ? this.name(n.item + "Position") : undefined;
    const variable = ctx.path && this.variable(n);
    const oldStarts = variable && this.name("oldStarts");
    const newStarts = variable && this.name("newStarts");
    if (variable) {
      this.w.line(
        `const ${oldStarts} = ${this.offsets(n, ctx, "prev", prevList)};`,
      );
      this.w.line(
        `const ${newStarts} = ${this.offsets(n, ctx, "next", nextList)};`,
      );
    }
    const batch = ctx.path && this.name(n.item + "BatchStart");
    if (batch) this.w.line(`const ${batch} = patches.length;`);
    const row = (source: boolean, before: boolean) => {
      if (!ctx.path) return;
      const fields = [
        `first: patches.length === ${batch}`,
        `start: ${ctx.offset}`,
        `width: ${variable ? 1 : this.rowWidth(n)}`,
      ];
      if (source) {
        fields.push(
          variable
            ? `source: ${oldStarts}[sourceIndex]`
            : "source: sourceIndex",
        );
        if (parent && !variable && this.rowWidth(n) === 1)
          fields.push(`last: sourceIndex === ${prevList}.length - 1`);
        if (variable)
          fields.push(
            `span: ${oldStarts}[sourceIndex + 1] - ${oldStarts}[sourceIndex]`,
          );
      }
      if (before)
        fields.push(
          variable
            ? `before: anchorIndex < 0 ? -1 : ${oldStarts}[anchorIndex]`
            : "before: anchorIndex",
        );
      this.w.line(
        `at: [${ctx.path.join(", ")}], rows: { ${fields.join(", ")} },`,
      );
    };
    const insertPatch = () => {
      this.w.line(`patches.push({ op: "insert", nodes: ${itemNodes},`);
      this.w.indent(() => {
        row(false, true);
        this.w.line(`${placement} });`);
      });
    };
    // common: diff an item present on both sides
    const commonBody = this.scoped(() =>
      this.capture(2, () => {
        const prevItem = this.name(`prev${Item}`);
        const nextItem = this.name(`next${Item}`);
        const suffix = this.name(`${n.item}Suffix`);
        const scope = new Map(ctx.scope);
        scope.set(n.item, { prev: prevItem, next: nextItem });
        if (n.index)
          scope.set(n.index, { prev: "prevIndex", next: "nextIndex" });
        const children = this.capture(0, () =>
          this.diffNodes(
            n.children,
            { ...ctx, scope, suffix, offset: rowIndex },
            null,
          ),
        );
        if (!children.length) return;
        if (rowIndex)
          this.w.line(
            `const ${rowIndex} = ${ctx.offset} + ${variable ? `${newStarts}[nextIndex]` : `nextIndex * ${this.rowWidth(n)}`} + ${start ? 0 : 1};`,
          );
        this.w.line(`const ${prevItem} = ${prevList}[prevIndex];`);
        this.w.line(`const ${nextItem} = ${nextList}[nextIndex];`);
        this.w.line(
          `const ${suffix} = ${ctx.suffix} + "#" + ${nextKeys}[nextIndex];`,
        );
        this.w.raw(children);
      }),
    );

    // Only a root list with a row-local key and row-local bindings can
    // skip its siblings. A binding reading the list itself also needs them.
    let target = "";
    if (
      !ctx.scope.size &&
      n.of.k === "id" &&
      n.key?.k === "member" &&
      n.key.obj.k === "id" &&
      n.key.obj.name === n.item &&
      (!n.index || !listDeps(n.children).has(n.index)) &&
      nodeDeps(n).size === 1 &&
      !listDeps(n.children).has(n.of.name)
    ) {
      target = this.name(`${n.item}Changes`);
      this.w.line(
        `const ${target} = changes && ${this.h("changedRows")}(changes, ${json(n.of.name)}, ${prevList}, ${nextList}, ${nextKeyFn});`,
      );
    }
    this.w.line(
      `const ${prevKeys} = ${target ? target + " ? [] : " : ""}${prevList}.map(${prevKeyFn});`,
    );
    this.w.line(
      `const ${nextKeys} = ${target ? target + " ? " + target + ".keys : " : ""}${nextList}.map(${nextKeyFn});`,
    );
    this.w.line(
      `const ${startId} = (key) => ${ctx.suffix} + "#" + key + ${json(start ? String(start.nid) : `${n.nid}[`)};`,
    );
    if (endId !== startId)
      this.w.line(
        `const ${endId} = (key) => ${ctx.suffix} + "#" + key + ${json(end ? String(end.nid) : `${n.nid}]`)};`,
      );
    if (at)
      this.w.line(
        `const ${at} = (beforeId) => beforeId === ${parent} ? { parent: beforeId } : { before: beforeId };`,
      );
    this.w.line(`const ${append} = (index, ${itemNodes}) => {`);
    this.w.raw(insertBody);
    this.w.line("};");
    this.w.line(
      `${this.h("diffKeyedList")}(${prevKeys}, ${nextKeys}, ${startId}, ${endTarget}, {`,
    );
    this.w.indent(() => {
      this.w.block(
        "remove(key, sourceIndex)",
        () => {
          this.w.line('patches.push({ op: "remove",');
          this.w.indent(() => {
            row(true, false);
            this.w.line(`from: ${startId}(key), to: ${endId}(key) });`);
          });
        },
        "},",
      );
      this.w.line("insert(index, beforeId, anchorIndex) {");
      this.w.indent(() => {
        this.w.line(`const ${itemNodes} = [];`);
        this.w.line(`${append}(index, ${itemNodes});`);
        insertPatch();
      });
      if (parent) {
        this.w.line("},");
        if (!this.production)
          this.w.line(
            `clear() { patches.push({ op: "clearChildren", ${ctx.path ? `at: [${ctx.path.join(", ")}], ` : ""}id: ${parent} }); },`,
          );
        this.w.line("insertRange(first, limit, beforeId, anchorIndex) {");
        this.w.indent(() => {
          this.w.line(`const ${itemNodes} = [];`);
          this.w.line(
            `for (let index = first; index < limit; index++) ${append}(index, ${itemNodes});`,
          );
          insertPatch();
        });
      }
      this.w.line("},");
      this.w.block(
        "move(key, beforeId, sourceIndex, anchorIndex)",
        () => {
          this.w.line('patches.push({ op: "move",');
          this.w.indent(() => {
            row(true, true);
            this.w.line(
              `from: ${startId}(key), to: ${endId}(key), ${placement} });`,
            );
          });
        },
        "},",
      );
      if (commonBody.length) {
        this.w.line("common(prevIndex, nextIndex) {");
        this.w.raw(commonBody);
        this.w.line("},");
      } else {
        this.w.line("common() {},");
      }
    });
    this.w.line(`}, ${n.line}${target ? ", " + target : ""});`);
  }
}
