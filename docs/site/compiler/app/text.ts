import { plainView, SHOW, SHOW_STATE, USER } from "./ids.ts";
import type { State } from "./memory.ts";
import { compilePlaces } from "./position.ts";

// Use the same two templates as examples 3–5 in the slide deck.
function pair(source: typeof USER) {
  return {
    template: source.template,
    id: plainView(source),
    code: source.unit.code.map((line) => line.text).join("\n"),
    position: compilePlaces(source.template),
  };
}
const simple = pair(USER);
const conditional = pair(SHOW);

export type Scenario = "edit" | "insert" | "remove" | "outside" | "same";
export function plan(scenario: Scenario, value: string) {
  const branch = scenario === "insert" || scenario === "remove";
  const views = branch ? conditional : simple;
  const prev: State = branch
    ? { ...SHOW_STATE, isShow: scenario === "remove" }
    : { name: "Ann" };
  const next: State = branch
    ? { ...SHOW_STATE, isShow: scenario === "insert", productName: value }
    : { name: scenario === "same" ? prev.name : value };

  const patches = views.id.diff(prev, next);
  const orders = views.position.view.diff(prev, next);
  return {
    scenario,
    views,
    prev,
    next,
    patches,
    orders,
    byId: patches.find((p) => p.op === "text"),
    byPosition: orders.find((p) => p.op === "text"),
  };
}
export type Plan = ReturnType<typeof plan>;
