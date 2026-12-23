import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { courseView, initialCourse } from "../../frontend/engine-course.ts";
import { programs } from "./engine-course.ts";

const select = courseView();
test.each(programs.map((source, step) => ({ source, step })))(
  "the complete file and terminal output agree at index $step",
  ({ source, step }) => {
    const view = select({ ...initialCourse, step });
    const text = view.lines
      .map((line) => line.tokens.map((token) => token.text).join(""))
      .join("\n");
    expect(text).toBe(source);
    expect(view.lines.some((line) => line.added)).toBe(true);
    expect(
      execFileSync(process.execPath, ["--input-type=module", "-"], {
        input: text,
        encoding: "utf8",
        timeout: 3000,
      }).trim(),
    ).toBe(view.result);
  },
);
