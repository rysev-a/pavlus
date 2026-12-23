import { tsTokens } from "../scripts/highlight.ts";

// Both the server and the interactive view use the actual runnable example.
const steps = [
  {
    label: "Read the count",
    result: "injectMessage() → 4",
    at: "const injected =",
    note: "The store owns the count. The engine reads it once for this message.",
  },
  {
    label: "Call the application",
    result: "counter(message)",
    at: "const effects =",
    note: "The counter returns a request to set the count to 5. The store still holds 4.",
  },
  {
    label: "Find the plugin",
    result: 'plugins["store"]',
    at: "const plugin =",
    note: "The effect names the store. The engine looks up the plugin that can carry out the request.",
  },
  {
    label: "Apply the effect",
    result: "count = 5",
    at: "plugin.handle(",
    note: "The store writes 5. It can use the dispatch function to send another message.",
  },
];

export function engineWalk(source: string) {
  const start = source.indexOf("class Engine {");
  const end = source.indexOf("\n}", start);
  if (start < 0 || end < 0) throw Error("Missing Engine in 00-engine.js");
  const code = source.slice(start, end + 2);
  const rows = code.split("\n");
  const lines = tsTokens(code).map((parts, index) => ({
    index,
    step: steps.findIndex(({ at }) => rows[index].includes(at)),
    tokens: parts.map(({ t, c }, index) => ({
      index,
      text: t,
      kind: c ? "tk-" + c : "",
    })),
  }));
  if (steps.some((_, i) => !lines.some((line) => line.step === i)))
    throw Error("The walkthrough no longer matches 00-engine.js");

  return ({ step }: { step: number }) => ({
    lines: lines.map((line) => ({ ...line, active: line.step === step })),
    steps: steps.map(({ label, result, note }, index) => ({
      index,
      label,
      result,
      note,
      hidden: String(step !== index),
      number: index + 1,
      pressed: String(step === index),
    })),
    count: step === steps.length - 1 ? 5 : 4,
    next: (step + 1) % steps.length,
    previous: step - 1,
    first: step === 0,
    last: step === steps.length - 1,
  });
}
