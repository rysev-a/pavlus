import "./lab.css";

export const json = (value: unknown) => JSON.stringify(value, null, 2);

// Tokens stay plain text so compiled templates and HTML listings can share them.
export function codeLines(source: string, focus?: RegExp) {
  const pattern =
    /("(?:\\.|[^"\\])*"|\/\/.*|\b(?:return|if|else|function|const|let|export|import|from|case|switch|type|true|false|for|in|of|key|undefined)\b|\b\d+\b)/g;
  return source.split("\n").map((line, i) => ({
    number: i + 1,
    focus: !!focus?.test(line),
    tokens: line
      .split(pattern)
      .map((text, index) => ({
        text,
        index,
        kind: !(index % 2)
          ? ""
          : text.startsWith('"')
            ? "string"
            : text.startsWith("//")
              ? "note"
              : /^\d/.test(text)
                ? "number"
                : "word",
      }))
      .filter((token) => token.text),
  }));
}
