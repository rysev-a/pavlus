// ---- highlighting: pure, line by line ----

export type TokenClass =
  | "plain"
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "tag"
  | "attr"
  | "event"
  | "expr"
  | "type"
  | "prop";

export interface Token {
  i: number;
  t: string;
  c: TokenClass;
}

export interface Line {
  n: number;
  tokens: Token[];
}

type Rule = [RegExp, TokenClass];

const PAVLUS_KEYWORDS = /^(for|in|key|if|else|import|from|outlet)\b/;

const TS_KEYWORDS =
  /^(import|export|from|const|let|var|function|return|if|else|for|while|class|extends|new|this|type|interface|as|typeof|async|await|default|readonly|override|static|public|private|null|undefined|true|false|void|of|in|switch|case|break|continue|throw|try|catch|finally)\b/;

/** A pavlus line: indentation, a tag or a keyword, attributes, text. */
function pavlusLine(line: string): [string, TokenClass][] {
  const out: [string, TokenClass][] = [];
  const indent = /^\s*/.exec(line)![0];
  let rest = line.slice(indent.length);
  if (indent) out.push([indent, "plain"]);
  if (rest.startsWith("//")) return [...out, [rest, "comment"]];
  if (rest.startsWith("|")) {
    out.push(["|", "keyword"]);
    rest = rest.slice(1);
    return [...out, ...interpolated(rest, "plain")];
  }
  const kw = PAVLUS_KEYWORDS.exec(rest);
  if (kw) {
    out.push([kw[0], "keyword"]);
    rest = rest.slice(kw[0].length);
  } else if (rest.startsWith("+")) {
    const m = /^\+(\{[^}]*\}|[\w]+)/.exec(rest);
    if (m) {
      out.push([m[0], "type"]);
      rest = rest.slice(m[0].length);
    }
  } else {
    const m = /^[a-z][\w-]*/.exec(rest);
    if (m) {
      out.push([m[0], "tag"]);
      rest = rest.slice(m[0].length);
    }
  }
  const rules: Rule[] = [
    [/^\/\/.*$/, "comment"],
    [/^"(?:[^"\\]|\\.)*"/, "string"],
    [/^\{[^}]*\}/, "expr"],
    [/^@[\w.]+(?:\.[a-z]+)*/, "event"],
    [/^[.#][\w-]+/, "attr"],
    [/^class:[\w-]+/, "attr"],
    [/^[\w-]+(?==)/, "prop"],
    [/^\d+(?:\.\d+)?/, "number"],
    [/^(?:for|in|key|if|else)\b/, "keyword"],
  ];
  return [...out, ...scan(rest, rules)];
}

/** Text with `{expr}` holes. */
function interpolated(text: string, base: TokenClass): [string, TokenClass][] {
  return scan(text, [[/^\{[^}]*\}/, "expr"]], base);
}

/** Cuts `text` with the first rule that matches at each position; the rest is `base`. */
function scan(
  text: string,
  rules: Rule[],
  base: TokenClass = "plain",
): [string, TokenClass][] {
  const out: [string, TokenClass][] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push([plain, base]);
    plain = "";
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    // a rule can only start at a word boundary, so `class` in `subclass` stays plain
    const boundary = i === 0 || !/[\w-]/.test(text[i - 1]);
    let hit: [string, TokenClass] | null = null;
    if (boundary || /^[\s"{@.#(]/.test(rest)) {
      for (const [re, cls] of rules) {
        const m = re.exec(rest);
        if (m && m[0]) {
          hit = [m[0], cls];
          break;
        }
      }
    }
    if (hit) {
      flush();
      out.push(hit);
      i += hit[0].length;
    } else {
      plain += text[i];
      i++;
    }
  }
  flush();
  return out;
}

const TS_RULES = (inBlock: boolean): Rule[] =>
  inBlock
    ? []
    : [
        [/^\/\/.*$/, "comment"],
        [/^\/\*.*?\*\//, "comment"],
        [/^`(?:[^`\\]|\\.)*`/, "string"],
        [/^"(?:[^"\\]|\\.)*"/, "string"],
        [/^'(?:[^'\\]|\\.)*'/, "string"],
        [/^\d+(?:\.\d+)?/, "number"],
        [TS_KEYWORDS, "keyword"],
        [/^[A-Z][\w]*/, "type"],
      ];

const CSS_RULES: Rule[] = [
  [/^\/\*.*?\*\//, "comment"],
  [/^"(?:[^"\\]|\\.)*"/, "string"],
  [/^'(?:[^'\\]|\\.)*'/, "string"],
  [/^--[\w-]+/, "attr"],
  [/^[.#][\w-]+/, "tag"],
  [/^[\w-]+(?=\s*:)/, "prop"],
  [/^-?\d*\.?\d+(?:px|rem|em|%|fr|vh|vw|s|ms|deg)?/, "number"],
  [/^@[\w-]+/, "keyword"],
];

/** The kind of file, from its name. */
const kindOf = (file: string): "pavlus" | "ts" | "css" | "text" =>
  file.endsWith(".pavlus")
    ? "pavlus"
    : /\.(?:[cm]?[jt]sx?|json)$/.test(file)
      ? "ts"
      : file.endsWith(".css")
        ? "css"
        : "text";

/** Highlights a whole file. Pure: the tokens of a line always join back to the line. */
export function highlight(file: string, text: string): Line[] {
  const kind = kindOf(file);
  let inBlock = false; // inside a /* ... */ that spans lines
  return text.split("\n").map((line, index) => {
    let parts: [string, TokenClass][];
    if (kind === "pavlus") parts = pavlusLine(line);
    else if (kind === "text") parts = [[line, "plain"]];
    else {
      const rules = kind === "css" ? CSS_RULES : TS_RULES(false);
      if (inBlock) {
        const end = line.indexOf("*/");
        if (end < 0) parts = [[line, "comment"]];
        else {
          inBlock = false;
          parts = [
            [line.slice(0, end + 2), "comment"],
            ...scan(line.slice(end + 2), rules),
          ];
        }
      } else {
        const open = /\/\*(?!.*\*\/)/.exec(line);
        if (open && !isInString(line, open.index)) {
          inBlock = true;
          parts = [
            ...scan(line.slice(0, open.index), rules),
            [line.slice(open.index), "comment"],
          ];
        } else parts = scan(line, rules);
      }
    }
    return {
      n: index + 1,
      tokens: parts.map(([t, c], i) => ({ i, t, c })),
    };
  });
}

/** Whether position `at` of `line` is inside a quoted string (an odd number of quotes before it). */
function isInString(line: string, at: number): boolean {
  const before = line.slice(0, at);
  return ['"', "'", "`"].some((q) => (before.split(q).length - 1) % 2 === 1);
}

/** Longest file shown whole; a longer one is cut (the page links to the file on GitHub). */
export const MAX_LINES = 1200;

/** A copyable listing, including the line breaks between highlighted lines. */
export function snippet(file: string, text: string): Token[] {
  const tokens: Token[] = [];
  for (const line of highlight(file, text)) {
    if (line.n > 1) tokens.push({ i: tokens.length, t: "\n", c: "plain" });
    for (const { t, c } of line.tokens) tokens.push({ i: tokens.length, t, c });
  }
  return tokens;
}
