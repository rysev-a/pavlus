// @vitest-environment jsdom
import { expect, test } from "vitest";
import { highlighted, listing, sourceTokens } from "../../scripts/highlight.ts";

test.each([
  [
    "users.pavlus",
    'import User from "./user.pavlus"\n  button(@click=edit(user)) {user.name}',
    "evt",
  ],
  ["Template", '  button(@click=save(user.id) title="A & B"', "evt"],
  ["counter.pavlus.js", "export function render(state) {}", "kw"],
  ["style.css", ".btn { color: #ffaabb; }", "key"],
  ["app.ts:10", 'const name = "Pavlus";\n// <view>', "str"],
  ["app.rs:5", "pub fn render(model: &Model) -> String {\n}", "kw"],
  ["index.html", '<main class="app"><div id="mount"></div></main>', "tag"],
  ["Terminal", "npm ci\nnpm run dev -w orbit\n", "fn"],
  ["views/feed.pavlus · 24–28", "button(@click=like) Like", "evt"],
  ["schema.sql · 8", "SELECT id, name FROM users WHERE id = $1;", "kw"],
  ["compose.yml", "services:\n  db:\n    image: postgres:17", "key"],
  ["Patches", '[{"op":"text", "text":"<script>alert(1)</script>"}]', "key"],
  ["trace", "GET /projects → 200", "kw"],
])(
  "%s keeps its exact source in static and live examples",
  (name, sample, kind) => {
    const block = document.createElement("pre");
    block.innerHTML = highlighted(name, sample);
    expect(block.querySelector(".tk-" + kind)).toBeTruthy();
    expect(block.querySelector("script, main")).toBeNull();
    expect(block.textContent).toBe(sample);
    const tokens = listing(name, sample);
    expect(tokens.map((token) => token.text).join("")).toBe(sample);
    expect(tokens.some((token) => token.kind === "tk-" + kind)).toBe(true);
  },
);

test("code after a multiline SQL string stays executable TypeScript", () => {
  const lines = sourceTokens(
    "projects.ts",
    "pg.query(`select id,\nname from users`);\nreturn http.json(rows);",
  );
  expect(lines[1][0].c).toBe("str");
  expect(lines[2][0]).toEqual({ c: "kw", t: "return" });
});
