import domSource from "../../../../framework/client/src/plugins/dom/mod.ts?raw";
import { json } from "../../shared/lab.ts";
import { type Plan, plan, type Scenario } from "../app/text.ts";
import placeSource from "./place.ts?raw";
import template from "./text.pavlus";
import { type Frame, type TextTrace, traceText } from "./text-trace.ts";
import { walkthrough } from "../../shared/walkthrough.ts";
import "./text.css";

const original = (frame: Frame) => frame.children.find((n) => n.original)!;
const quote = (s: string) => JSON.stringify(s);

function steps(run: Plan, trace: TextTrace) {
  const change = run.byId;
  const from = quote(original(trace.before[0]).value);
  const to = change ? quote(change.text) : from;
  const structure = {
    edit: [
      "Keep the siblings in place",
      "The span stays first. The text is still the second child of the paragraph, at index 1.",
    ],
    same: [
      "Keep the siblings in place",
      "The new state has the same values. Both versions keep the paragraph exactly as it was.",
    ],
    insert: [
      "Insert the user first",
      "The if block inserts Ann before the product. The product keeps its ID. Its position moves from [0, 1] to [0, 2].",
    ],
    remove: [
      "Remove the user first",
      "Clearing the if block removes Ann. The product keeps its ID. Its position moves from [0, 2] to [0, 1].",
    ],
    outside: [
      "Insert an unexpected text node",
      "Another script inserts “Outside” before the target. Neither compiler received a state change for this extra sibling.",
    ],
  }[run.scenario];
  const missed = !trace.verified[1];
  return [
    {
      title: "Mount the template",
      description:
        "Follow the highlighted text. Pavlus registers its ID in a map. The experiment counts child nodes from zero at each level.",
      tab: 0,
    },
    {
      title: "Compare the two states",
      description: change
        ? `${to.length <= 24 ? from + " → " + to + ". " : ""}Both patches carry the new text. The ID stays fixed. The path uses the position after earlier patches run.`
        : "Both states produce the same text. No text patch is needed.",
      tab: 2,
    },
    { title: structure[0], description: structure[1], tab: 3 },
    {
      title: change ? "Resolve the address" : "Skip the lookup",
      description: !change
        ? "There is no text patch, so neither version needs to find a text node."
        : missed
          ? "The ID still resolves to the original node. Following childNodes[0] and then childNodes[1] now reaches the outside text."
          : "The DOM plugin looks up the node in its mount’s map. The other version follows childNodes from the root to the paragraph and then to the text.",
      tab: change ? 4 : 3,
    },
    {
      title: missed
        ? "The position reached the wrong text"
        : change
          ? "Write to the original text node"
          : "Leave the text alone",
      description: missed
        ? "The ID update reached the intended node. The positional update overwrote the outside text and left the original unchanged."
        : change
          ? "Both writes changed the original Text object in place. The check compares its identity and content with the expected result."
          : "Both versions kept the same Text object and its original value. There were no text writes.",
      tab: 5,
    },
  ];
}

const tabs = ["Template", "render()", "diff()", "Patches", "Lookup", "DOM"];
// Select the actual lines that locate and write the text. Keep both
// operations visible together even in the narrow side-by-side layout.
function excerpt(source: string, lines: RegExp) {
  return source
    .split("\n")
    .filter((line) => lines.test(line))
    .map((line) => line.trim())
    .join("\n");
}
const lookup = [
  [
    "// When mounting",
    excerpt(domSource, /inst\.nodes\.set\(/),
    "// Inside get()",
    excerpt(domSource, /inst\.nodes\.get\(/),
    "// Apply the text patch",
    excerpt(domSource, /\.textContent = p\.text/),
  ].join("\n"),
  [
    "// Inside nodeAt()",
    excerpt(placeSource, /let node = root|node\.childNodes|return node;/),
    "// Apply the text patch",
    excerpt(placeSource, /\.textContent = o\.text/),
  ].join("\n"),
];

function source(
  { run, trace }: ReturnType<typeof experiment>,
  side: number,
  tab: number,
): [string, RegExp] {
  const { views, patches, orders } = run;
  const code = side ? views.position.code : views.code;
  const split = code.indexOf("function diff(");
  const field = "name" in run.next ? "name" : "productName";
  switch (tab) {
    case 0:
      return [views.template, new RegExp("{" + field + "}")];
    case 1:
      return [
        code.slice(code.indexOf("function render("), split).trim(),
        new RegExp("state\\." + field),
      ];
    case 2:
      return [code.slice(split), new RegExp("prev\\." + field)];
    case 3:
      return [json(side ? orders : patches), /"op"|^\[\]$/];
    case 4:
      return [lookup[side], /nodes\.get|node\.childNodes|\.textContent =/];
    default: {
      const now = trace.after[side];
      return [
        `// Before\n${trace.before[side].html}\n\n// After\n${now.html}`,
        /^<p>/,
      ];
    }
  }
}

function tree(
  run: Plan,
  trace: TextTrace,
  side: number,
  frame: Frame,
  step: number,
) {
  const byId = side === 0;
  const target = original(frame);
  const planned = step > 0 && run.byId;
  const path =
    planned && run.byPosition ? run.byPosition.at : [0, target.index];
  const address = byId
    ? `nodes.get("${planned ? planned.id : target.id}")`
    : "root" + path.map((index) => `.childNodes[${index}]`).join("");
  const done = step === 4;
  const miss = step >= 3 && !trace.verified[side];
  const was = original(trace.before[side]);
  const rows = frame.children.map((node) => {
    const active = step >= 3 && planned ? node.selected : node.original;
    const label = byId
      ? node.id
        ? 'id "' + node.id + '"'
        : ""
      : `[0, ${node.index}]`;
    const name = node.outside ? "External" : node.kind;

    return {
      // Keep the original text's identity when another sibling is inserted.
      key: node.original
        ? "target"
        : node.outside
          ? "extra"
          : (node.id ?? node.kind + node.index),
      css: [
        "node",
        node.kind === "marker" ? "marker" : "",
        active ? "target" : "",
        node.original ? "original" : "",
        node.outside ? "outside" : "",
      ].join(" "),
      name,
      label,
      value: node.kind === "marker" ? "comment" : quote(node.value),
    };
  });
  const result = done
    ? miss
      ? "Wrong node"
      : run.byId
        ? "✓ Same Text node"
        : "✓ No write"
    : "Original text";

  return {
    id: byId ? "idTree" : "pathTree",
    heading: byId ? "By ID" : "By position",
    badge: byId ? "Pavlus" : "Experiment",
    parent: byId ? "Mounted paragraph" : "root.childNodes[0]",
    miss,
    rows,
    result,
    address: step > 0 && !planned ? "No text patch" : address,
    change:
      quote(was.value) +
      (done && was.value !== target.value ? " → " + quote(target.value) : ""),
  };
}

type Config = { scenario: Scenario; value: string };
function experiment(config: Config) {
  const run = plan(config.scenario, config.value);
  const trace = traceText(run);
  // Reserve enough rows for the larger DOM, including the two if markers.
  const height = Math.max(
    ...[...trace.before, ...trace.ready].map((f) => f.children.length),
  );

  const takeaway =
    run.scenario === "outside"
      ? "An ID survives this insertion because the original text is still mounted. Replacing the original node would also invalidate the stored reference."
      : "Use IDs when the node needs a stable address. Positions work when the renderer controls the whole subtree and counts every earlier change.";

  return {
    config,
    run,
    trace,
    steps: steps(run, trace),
    height: "--rows:" + height,
    takeaway,
  };
}

walkthrough({
  template,
  initial: { scenario: "edit", value: "Bob" } as Config,
  tabs,
  run: experiment,
  configure({ id, event }, config) {
    if (id === "value") return { ...config, value: event!.value! };
    if (id === "scenario") {
      const scenario = event!.value as Scenario;
      return {
        scenario,
        value:
          scenario === "same"
            ? "Ann"
            : ["insert", "remove"].includes(scenario)
              ? "Milk"
              : "Bob",
      };
    }
  },
  display({ run, trace, config, height, takeaway, steps }, step) {
    const frames = [
      trace.before,
      trace.before,
      trace.ready,
      trace.located,
      trace.after,
    ][step];
    return {
      height,
      takeaway,
      trees: frames.map((frame, side) => tree(run, trace, side, frame, step)),
      value: config.value,
      disabled: config.scenario === "same",
      finish: step === steps.length - 1 ? "Start over" : "Show result",
    };
  },
  code(demo, tab) {
    return { idCode: source(demo, 0, tab), pathCode: source(demo, 1, tab) };
  },
});
