import "./lab.css";
import { sourceTokens } from "../scripts/highlight.ts";

export const json = (value: unknown) => JSON.stringify(value, null, 2);

export function codeLines(source: string, tab: string, focus?: RegExp) {
  const language = tab === "DOM" ? "HTML" : tab;
  return sourceTokens(language, source).map((tokens, i) => ({
    number: i + 1,
    focus: !!focus?.test(tokens.map(({ t }) => t).join("")),
    tokens: tokens
      .filter(({ t }) => t)
      .map(({ t, c }, index) => ({
        text: t,
        index,
        kind: c ? "tk-" + c : "",
      })),
  }));
}
