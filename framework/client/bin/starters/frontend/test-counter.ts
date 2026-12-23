import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileToView } from "@pavlus/client/compiler";

test("the counter updates just its text", () => {
  const source = readFileSync(
    new URL("./counter.pavlus", import.meta.url),
    "utf8",
  );
  const view = compileToView(source);
  const patches = view.diff({ pages: 0 }, { pages: 1 });
  assert.equal(patches.length, 1);
  assert.equal(patches[0].op, "text");
  assert.equal(patches[0].text, "Pages read: 1");
});
