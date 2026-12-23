/**
 * The page may only show what the compiler really does. These tests hold the
 * trace (chunks, notes on the code, recorded runs) to the real parser, code
 * generator and runtime.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { generate } from "../../../../framework/client/src/compiler/codegen.ts";
import { compileToView } from "../../../../framework/client/src/compiler/mod.ts";
import type { View } from "../../../../framework/client/src/runtime/vnode.ts";
import {
  parseEvent,
  parseExpr,
} from "../../../../framework/client/src/template/expr.ts";
import { parse } from "../../../../framework/client/src/template/parser.ts";
import { LESSONS } from "../app/lessons.ts";
import { Now } from "../app/parts.ts";
import { segments } from "../app/scan.ts";
import { tourOf } from "../app/tour.ts";
import { type Unit, unitOf } from "../app/unit.ts";
import { VIEWS } from "../app/views/mod.ts";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".pavlus") && !f.includes("node_modules"))
    .map((f) => join(root, dir, f));

const templates: [string, string][] = [
  ...files("framework/client/src/compiler/__fixtures__"),
  ...files("framework/ui-kit/src"),
  ...files("applications/rubik/app"),
].map((f) => [f.slice(root.length), readFileSync(f, "utf8")]);
for (const l of LESSONS) {
  templates.push([`lesson ${l.id}`, l.template]);
  for (const ch of l.children ?? []) templates.push([ch.file, ch.template]);
}

/** Every chunk says which field it filled; read the chunk again and compare. */
function checkChunks(u: Unit, name: string): void {
  for (const line of u.lines) {
    const text = segments(line)
      .map((s) => s.text)
      .join("");
    assert.equal(text, line.raw, `${name}:${line.no} chunks cover the line`);
    for (const ch of line.chunks) {
      const where = `${name}:${line.no} ${ch.text} → #${ch.nid} ${ch.field}`;
      assert.equal(line.raw.slice(ch.from, ch.to), ch.text, where);
      assert.equal(ch.segs.map((s) => s.text).join(""), ch.text, where);
      if (ch.nid === null) continue;
      const node = u.nodes.get(ch.nid);
      assert.ok(node, where);
      if (ch.field === "type") continue;
      const it = node.items.find((x) => x.chunks.includes(ch.id));
      assert.ok(it, `${where}: the field exists`);
      const at = { line: 1, col: 1 };
      if (it.kind === "event") {
        const e = it.raw as { msg: string; args: unknown[] };
        const again = parseEvent(ch.exprs[0].src, at);
        assert.deepEqual(again.args, e.args, where);
        assert.equal(again.msg, e.msg, where);
      } else
        assert.deepEqual(
          ch.exprs.map((e) => parseExpr(e.src, at)),
          it.exprs,
          where,
        );
      if (it.label && !ch.text.startsWith("#") && it.group !== "branches")
        assert.ok(ch.text.includes(it.label), where);
    }
  }
  // and nothing in the AST is left without a chunk, but the defaults
  for (const n of u.nodes.values())
    for (const it of n.items)
      if (!it.chunks.length)
        assert.ok(
          (it.path === "tag" && it.raw === "div") ||
            it.path === "name" ||
            it.raw === "\n",
          `${name} #${n.nid} ${it.path} comes from no chunk`,
        );
}

test(`chunks are the fields of the real AST (${templates.length} templates)`, () => {
  assert.ok(templates.length > 30);
  for (const [name, source] of templates)
    checkChunks(unitOf(0, name, source), name);
});

test("the noted code is the code of the compiler, line by line", () => {
  for (const [name, source] of templates) {
    const u = unitOf(0, name, source);
    assert.equal(
      u.code.map((l) => l.text).join("\n"),
      generate(parse(source)).code,
      name,
    );
    for (const l of u.code)
      if (l.fn === "diff" && l.owner !== null)
        assert.ok(
          u.nodes.get(l.owner)!.reads.length,
          `${name}:${l.i} a static node owns update code`,
        );
  }
});

test("the custom template editor traces the match subject, cases and branch switch", () => {
  const t = tourOf({
    id: "own",
    title: "Role",
    about: "",
    file: "role.pavlus",
    template: `match user.role
  "admin"
    b Admin
  response.user_role
    p Same role
  _
    p Unknown`,
    state: { user: { role: "guest" }, response: { user_role: "guest" } },
    changes: [
      {
        label: "Change the response role",
        next: { user: { role: "guest" }, response: { user_role: "admin" } },
        fine: true,
      },
    ],
    fine: [],
    keys: {},
  });
  checkChunks(t.main, "role");
  assert.deepEqual(t.main.nodes.get(0)?.reads.sort(), ["response", "user"]);
  const scene = t.steps.at(-1)!.scene!;
  assert.deepEqual(
    scene.patches.map((p) => p.patch.op),
    ["clear", "insert"],
  );
  assert.deepEqual(
    scene.dom,
    compileToView(t.lesson.template).render(scene.next),
  );
});

test("a recorded run returns the patches of the real view", () => {
  for (const lesson of LESSONS) {
    const components: Record<string, View> = {};
    for (const ch of lesson.children ?? [])
      components[ch.local] = compileToView(ch.template);
    const view = compileToView(lesson.template, { components });
    const t = tourOf(lesson);
    lesson.changes.forEach((_, j) => {
      const scenes = t.steps.filter((s) => s.scene?.change === j);
      const last = scenes[scenes.length - 1].scene!;
      assert.ok(last.applied);
      assert.deepEqual(
        last.patches.map((p) => p.patch),
        view.diff(last.prev, last.next),
        `${lesson.id}, change ${j + 1}`,
      );
      assert.deepEqual(last.dom, view.render(last.next));
    });
  }
});

test("every step has words, every main idea has its step", () => {
  for (const lesson of LESSONS) {
    const t = tourOf(lesson);
    const ids = t.steps.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, `${lesson.id}: ids repeat`);
    for (const k of Object.keys(lesson.keys))
      assert.ok(ids.includes(k), `${lesson.id}: no step ${k}`);
    for (const s of t.steps) {
      assert.ok(s.title && s.text && s.by, `${lesson.id} ${s.id}`);
      assert.doesNotMatch(s.title + s.text, /undefined|NaN|\[object/, s.id);
    }
  }
});

test("by the last step every chunk, token, field and code line was shown", () => {
  for (const lesson of LESSONS) {
    const t = tourOf(lesson);
    for (const u of t.units) {
      for (const ch of u.chunks)
        assert.ok(
          t.born.has(`c:${u.index}:${ch.id}`),
          `${lesson.id} ${ch.text}`,
        );
      for (const n of u.nodes.values())
        for (const it of n.items)
          assert.ok(
            t.born.has(`f:${u.index}:${n.nid}:${it.path}`),
            `${lesson.id} #${n.nid} ${it.path}`,
          );
      for (const l of u.code)
        if (l.text)
          assert.ok(
            t.born.has(`k:${u.index}:${l.i}`),
            `${lesson.id} ${l.text}`,
          );
    }
  }
});

test("all five diagrams draw every step", () => {
  assert.equal(VIEWS.length, 5);
  for (const lesson of LESSONS) {
    const t = tourOf(lesson);
    t.steps.forEach((s, i) => {
      for (const v of VIEWS) {
        const html = v.draw(new Now(t, i));
        assert.ok(html.length > 200, `${v.id} ${lesson.id} ${s.id}`);
        assert.doesNotMatch(
          html.replace(/payload: <span class="j-k">undefined</g, ""),
          />undefined<|NaN|\[object/,
          `${v.id} ${lesson.id} ${s.id}`,
        );
      }
    });
  }
});
