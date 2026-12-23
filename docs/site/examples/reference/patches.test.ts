import { expect, test } from "vitest";
import { compileAll, patchJson } from "../../scripts/run.ts";

test("compact patch listings preserve every compiler operation", () => {
  const examples = compileAll();
  for (const { steps } of examples) {
    for (const { json, patches } of steps) {
      expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(patches)));
    }
  }
  const branch = examples.find(({ ex }) => ex.id === "if")!.steps[0].json;
  expect(branch).toContain('"at": [0], "end": [2]');
  expect(branch).toContain('"attrs": { "class": "done" }');
  expect(branch.split("\n").length).toBeLessThanOrEqual(16);

  const loop = examples.find(({ ex }) => ex.id === "for")!;
  expect(loop.steps[0].json).toContain('"op": "insert", "nodes": [{');
  for (const { json } of loop.steps) {
    expect(json.split("\n").length).toBeLessThanOrEqual(13);
  }
});

test("brackets, commas and line breaks in patch text stay literal", () => {
  const text = 'A, B [1,2]\n{ "key": "value" }';
  const json = patchJson([{ op: "text", at: [0, 1], id: "3", text }]);
  expect(JSON.parse(json)[0].text).toBe(text);
  expect(patchJson([])).toBe("[]");
});
