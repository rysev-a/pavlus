import { codeLines, highlighted } from "./highlight.ts";

// Compare the small lesson files at build time. Match raw lines before
// highlighting so the markup never affects which lines count as edits.
export function lessonDiff(name: string, before: string, after: string) {
  const old = before.split("\n");
  const current = after.split("\n");
  const lengths = Array.from({ length: old.length + 1 }, () => new Uint32Array(current.length + 1));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = current.length - 1; j >= 0; j--) {
      lengths[i][j] = old[i] === current[j]
        ? 1 + lengths[i + 1][j + 1]
        : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const html = highlighted(name, after);
  // A full rewrite may share only blank lines and closing braces.
  if (lengths[0][0] < current.length * 0.1) return codeLines(html);

  const next = html.split("\n");
  let i = 0, j = 0;
  const lines = [];
  while (j < current.length) {
    if (i < old.length && old[i] === current[j]) {
      lines.push(`<span class="line">${next[j++]}</span>`);
      i++;
    } else if (i < old.length && lengths[i + 1][j] >= lengths[i][j + 1]) {
      i++;
    } else {
      lines.push(`<span class="line added">${next[j++]}</span>`);
    }
  }
  return lines.join("");
}
