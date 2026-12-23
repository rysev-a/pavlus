/**
 * The slides show code and data by hand-picked lines. These tests look each of
 * them up in the compiler, so a change there cannot leave a slide behind.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  change,
  LISTINGS,
  LONGER_TOKENS,
  page,
  SOURCE,
  TOKENS,
  unit,
} from "../app/hello.ts";
import { DECKS } from "../app/decks.ts";
import * as ids from "../app/ids.ts";
import { COPIES } from "../app/id-slides.ts";
import { marked } from "../app/if-slides.ts";
import * as lines from "../app/lines.ts";
import {
  LOOKS,
  PLACE_ACTORS,
  PLACE_AFTER,
  PLACE_DIFF,
  PLACE_LISTINGS,
  PLACE_RENDER,
  PLACE_STORIES,
  SHOW_PLACES,
  USER_PLACES,
} from "../app/place-slides.ts";
import { AST, DIFF, RENDER } from "../app/slides.ts";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const squeeze = (s: string): string => s.replace(/\s+/g, "");
const fill = (line: string): string =>
  line
    .replace("«tag»", "p")
    .replace("«text»", "Hello, ")
    .replaceAll("«name»", "name");

/** Every fragment between two `…` stands in `source`, one after another. */
function follow(lines: string[], source: string): void {
  let at = 0;
  for (const line of lines)
    for (const part of line.split("…").map(squeeze).filter(Boolean)) {
      const i = source.indexOf(part, at);
      expect(i, `not in the source, or out of order: ${line}`).toBeGreaterThan(
        -1,
      );
      at = i + part.length;
    }
}

test.each([
  ...LISTINGS,
  ...lines.LINES_LISTINGS,
  ...ids.IDS_LISTINGS,
  ...PLACE_LISTINGS,
])("the lines of $file are the real ones", (l) => {
  follow(l.lines, squeeze(readFileSync(root + l.file, "utf8")));
});

test("the two functions are the generated ones", () => {
  const code = squeeze(unit.code.map((l) => l.text).join("\n"));
  follow(RENDER.map(fill), code);
  follow(DIFF.map(fill), code);
});

test("the data is the AST, without empty fields", () => {
  const shown = new Function(`return (${AST.map(fill).join("\n")})`)();
  expect(unit.ast.nodes).toHaveLength(1);
  expect(unit.ast.nodes[0]).toMatchObject(shown);
  expect(shown.children[0].parts).toEqual(
    (unit.ast.nodes[0] as { children: { parts: unknown[] }[] }).children[0]
      .parts,
  );
});

test("the chunks, the tokens and the machine", () => {
  expect(unit.chunks.map((c) => c.text)).toEqual(["p", "Hello, ", "{name}"]);
  expect(TOKENS).toEqual([
    { t: "id", v: "name", pos: 0 },
    { t: "eof", v: "", pos: 4 },
  ]);
  expect(LONGER_TOKENS.map((t) => t.t)).toEqual(["id", "p", "id", "eof"]);
  expect(page("Ann")).toBe("<p>Hello, Ann</p>");
  expect(change("Ann", "Ann")).toEqual([]);
  expect(change("Ann", "Bob")).toEqual([
    { op: "text", at:[0,0], id: "1", text: "Hello, Bob" },
  ]);
});

const treeOf = (v: lines.Variant) =>
  [...v.unit.nodes.values()]
    .sort((a, b) => a.nid - b.nid)
    .map((n) => [n.nid, n.node.type, n.depth, n.reads.join()]);
const diffOf = (v: lines.Variant): string =>
  squeeze(
    v.unit.code
      .filter((l) => l.fn === "diff" && !l.text.trim().startsWith("//"))
      .map((l) => l.text)
      .join("\n"),
  );

test("without a blank nothing can change", () => {
  expect(treeOf(lines.plainUnit).every((n) => n[3] === "")).toBe(true);
  expect(lines.plainUnit.change("Ann", "Bob")).toEqual([]);
  expect(lines.plainUnit.page("Ann")).toBe(
    '<p><span>this is text</span>and this is text<a href="/to/something">and this is link</a></p>',
  );
  follow(lines.PLAIN_DIFF, diffOf(lines.plainUnit));
  expect(diffOf(lines.plainUnit)).not.toContain("patches.push");
});

test("a blank in the middle text: box 3 reads, has an id, changes alone", () => {
  const v = lines.VARIANTS.middle;
  expect(treeOf(v)).toEqual([
    [0, "element", 0, "name"],
    [1, "element", 1, ""],
    [2, "text", 2, ""],
    [3, "text", 1, "name"],
    [4, "element", 1, ""],
    [5, "text", 2, ""],
  ]);
  const ids = [
    ...JSON.stringify(v.view.render(lines.stateOf("Ann"))).matchAll(
      /"id":"([^"]*)"/g,
    ),
  ];
  expect(ids.map((m) => m[1])).toEqual(["3"]);
  follow(
    lines.MIDDLE_DIFF.map((l) => fill(l).replace("«words»", "and this is ")),
    diffOf(v),
  );
  for (const gone of ["span", "link", "href"])
    expect(diffOf(v)).not.toContain(gone);
  expect(v.change("Ann", "Ann")).toEqual([]);
});

test("the order goes to the box with the blank", () => {
  const { first, middle, last, href } = lines.VARIANTS;
  expect(first.change("Ann", "Bob")).toEqual([
    { op: "text", at:[0,0,0], id: "2", text: "this is Bob" },
  ]);
  expect(middle.change("Ann", "Bob")).toEqual([
    { op: "text", at:[0,1], id: "3", text: "and this is Bob" },
  ]);
  expect(last.change("Ann", "Bob")).toEqual([
    { op: "text", at:[0,2,0], id: "5", text: "and this is Bob" },
  ]);
  expect(href.change("Ann", "Bob")).toEqual([
    { op: "attr", at:[0,2], id: "4", name: "href", value: "/bob" },
  ]);
  for (const v of Object.values(lines.VARIANTS))
    expect(v.change("Ann", "Bob")[0]).toHaveProperty("id", String(v.box));
});

test("lines are joined without a gap, unless the text has one", () => {
  expect(lines.VARIANTS.middle.page("Ann")).toContain(
    "</span>and this is Ann<a",
  );
  expect(lines.spaced.page("Ann")).toContain("</span> and this is Ann <a");
});

const fillIds = (line: string): string =>
  fill(line.replace(/[‹›]/g, ""))
    .replaceAll("«p»", "p")
    .replaceAll("«span»", "span")
    .replaceAll("«show»", "isShow")
    .replaceAll("«product»", "productName");
const userLine = (line: string): string =>
  fillIds(line).replace("«text»", "Text").replaceAll("«user»", "User ");
const codeOf = (c: ids.Compiled): string =>
  squeeze(c.unit.code.map((l) => l.text).join("\n"));
const evaluate = (rows: string[]): unknown =>
  new Function(
    `return (${rows.map((l) => userLine(l.replace("«text»", "Text"))).join("\n")})`,
  )();

test("User without a bar is a tag", () => {
  expect(ids.TYPED.html({ name: "Ann" })).toBe(
    "<p><span>Text</span><User>Ann</User></p>",
  );
  expect(ids.USER.html({ name: "Ann" })).toBe(
    "<p><span>Text</span>User Ann</p>",
  );
});

test("the id 3: in the data, in both functions, in the note, in the order", () => {
  expect(ids.USER.unit.ast.nodes[0]).toMatchObject(
    evaluate(ids.USER_AST) as object,
  );
  const line = (l: string) => userLine(l.replace("«text»", "Text"));
  follow(ids.USER_RENDER.map(line), codeOf(ids.USER));
  follow(ids.USER_DIFF.map(line), codeOf(ids.USER));
  expect(ids.USER.view.render({ name: "Ann" })).toMatchObject(
    evaluate(ids.USER_NOTES) as object,
  );
  expect(ids.ids(ids.USER, { name: "Ann" })).toEqual(["3"]);
  expect(ids.USER.diff({ name: "Ann" }, { name: "Bob" })).toEqual([
    { op: "text", at:[0,1], id: "3", text: "User Bob" },
  ]);
});

test("copies of a template have something in front of the id", () => {
  for (const c of COPIES) expect(c.prefix + c.own).toBe(c.id);
  follow(
    ids.LIST_SUFFIX.map((l) => l.replace(/[‹›]/g, "")),
    codeOf(ids.LIST),
  );
});

test("an if: two markers, and one order for each change", () => {
  const { isShow: _, ...rest } = ids.SHOW_STATE;
  const off = { ...rest, isShow: false };
  const on = { ...rest, isShow: true };
  expect(ids.ids(ids.SHOW, off)).toEqual(["3s", "3e", "5"]);
  expect(ids.ids(ids.SHOW, on)).toEqual(["3s", "4", "3e", "5"]);
  expect(ids.SHOW.diff(off, on)).toEqual([
    {
      op: "insert",
      at:[0,2], before: "3e",
      nodes: [{ t: "text", id: "4", text: "Ann" }],
    },
  ]);
  expect(ids.SHOW.diff(on, off)).toEqual([
    { op: "clear", at:[0,1],end:[0,3], from: "3s", to: "3e" },
  ]);
  expect(ids.SHOW.diff(on, { ...on, userName: "Bob" })).toEqual([
    { op: "text", at:[0,2], id: "4", text: "Bob" },
  ]);
  expect(ids.SHOW.diff(off, { ...off, userName: "Bob" })).toEqual([]);
  expect(ids.SHOW.diff(off, { ...off, productName: "Milk" })).toEqual([
    { op: "text", at:[0,3], id: "5", text: "Milk" },
  ]);
  const line = (l: string) => fillIds(l).replaceAll("«user»", "userName");
  for (const part of [
    ids.SHOW_RENDER,
    ids.SHOW_SWITCH,
    ids.SHOW_INSIDE,
    ids.SHOW_LAST,
  ])
    follow(part.map(line), codeOf(ids.SHOW));
  expect(marked(on)).toBe("<p><span>text</span><!---->Ann<!---->Tea</p>");
});

test("the programs by place are the ones the experiment makes", () => {
  const line = (l: string) => l.replace(/[⟨⟩]/g, "").replace("«text»", "Text");
  const user = squeeze(USER_PLACES.code);
  follow(
    PLACE_RENDER.map((l) => userLine(line(l))),
    user,
  );
  follow(
    PLACE_DIFF.map((l) => userLine(line(l))),
    user,
  );
  const show = squeeze(SHOW_PLACES.code);
  for (const part of [PLACE_STORIES, PLACE_AFTER])
    follow(
      part.map((l) => fillIds(line(l)).replaceAll("«user»", "userName")),
      show,
    );
});

test("the stories look at the data less often", () => {
  expect(LOOKS.map((l) => [l.today, l.stories])).toEqual([
    [9, 4],
    [9, 5],
    [16, 7],
    [12, 4],
    [15, 6],
  ]);
});

test("a symbol keeps its letter, and no place is used twice", () => {
  const sources = [
    SOURCE,
    lines.ACTORS,
    ids.TYPED.template,
    ids.SHOW.template,
    PLACE_ACTORS,
  ];
  expect(DECKS).toHaveLength(sources.length);
  DECKS.forEach((deck, n) => {
    for (const b of deck.beats) {
      const seen = new Set<string>();
      const once = (key: string): void => {
        const at = `${deck.title}, ${deck.chapters[b.chapter]}, ${b.title}`;
        expect(seen.has(key), `${at}: ${key}`).toBe(false);
        seen.add(key);
      };
      for (const [, g, at, text] of b.scene.matchAll(
        /data-g="(\d+)" data-at="([^"]*)"[^>]*>([^<]*)</g,
      )) {
        const letter = text.replace("&nbsp;", " ").replace("&lt;", "<");
        expect(letter.replace("&gt;", ">")).toBe(sources[n][Number(g)]);
        once(`g ${g} ${at}`);
      }
      for (const [, kind, key] of b.scene.matchAll(/data-([kt])="([^"]*)"/g))
        once(`${kind} ${key}`);
    }
  });
});

test("every chapter has a slide, in order", () => {
  for (const deck of DECKS) {
    const order = deck.beats.map((b) => b.chapter);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(deck.chapters.length);
  }
});
