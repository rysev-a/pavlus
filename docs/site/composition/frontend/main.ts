import client from "../../../../framework/client/src/component/mod.ts?raw";
import { json } from "../../shared/lab.ts";
import { walkthrough } from "../../shared/walkthrough.ts";
import modules from "../app/modules.ts?raw";
import { type Scenario, type Trace, trace } from "../app/trace.ts";
import { appTemplate, boardTemplate, cardTemplate } from "../app/views.ts";
import { describe, summary } from "./describe.ts";
import template from "./main.pavlus";
import "./style.css";

type Config = { key: string; scenario: Scenario };

async function run(config: Config) {
  const result = await trace(config.scenario, config.key);
  const items = Object.values(result.final.board.items);
  const verified =
    items.length === result.rendered.length &&
    items.every(
      (item, i) =>
        item.title === result.rendered[i].title &&
        item.status === result.rendered[i].status,
    );
  const steps = result.steps.map((step) => {
    const [title, description] = describe(
      result.passes[step.pass],
      step,
      config.key,
    );
    return { title, description, tab: step.direction === "capture" ? 0 : 1 };
  });
  return { config, result, steps, verified };
}

function selected(run: Trace, at: number) {
  const step = run.steps[at];
  const pass = run.passes[step.pass];
  const call = pass.calls[step.direction === "perform" ? 0 : step.index];
  return { step, pass, call };
}

function source(run: Trace, at: number, tab: number) {
  const { step, pass, call } = selected(run, at);
  if (tab === 0)
    return {
      source: json({ message: call.message, state: call.state }),
      focus: /"id"/,
    };
  if (tab === 1)
    return {
      source: json(
        step.direction === "perform" ? pass.effects[step.index] : call.effects,
      ),
      focus: /"(id|path|url|onSuccess|onError)"/,
    };
  if (tab === 2) {
    const focus =
      call.level === "Card"
        ? new RegExp('case "' + call.message.id + '"')
        : call.level === "Board"
          ? /const child =|const board =/
          : /const parent =|const app =/;
    return { source: modules, focus };
  }
  if (tab === 3)
    return {
      source: [appTemplate, boardTemplate, cardTemplate].join("\n\n"),
      focus:
        call.level === "App"
          ? /\+Board/
          : call.level === "Board"
            ? /\+Card/
            : /@click/,
    };
  const section = client.slice(
    client.indexOf("function bubbleEffect"),
    client.indexOf("/** A store write's answer"),
  );
  return {
    source: section,
    focus:
      step.direction === "capture"
        ? /if \(!m.id.startsWith|const childState/
        : /out\[field\]|out\.path|scopePatches/,
  };
}

function graph(run: Trace, at: number, key: string) {
  const { step, pass, call } = selected(run, at);
  const current = (i: number) => (i === at ? "step" : null);
  function jump(n: number, direction = "capture", index = 0) {
    return run.steps.findIndex(
      (s) => s.pass === n && s.direction === direction && s.index === index,
    );
  }
  const name = (level: string) => (level === "Card" ? "Card " + key : level);
  const passes = run.passes.map((p, index) => ({
    index,
    number: "0" + (index + 1),
    label: p.calls[0].message.id.split(".").at(-1),
    active: String(index === step.pass),
    target: jump(index),
  }));
  const levels = pass.calls.map((c, index) => {
    const capture = jump(step.pass, "capture", index);
    const bubble = jump(step.pass, "bubble", index);
    // Hidden variants keep the block the same height throughout the trace.
    const variants = run.passes.flatMap((p, i) => {
      const row = p.calls[index];
      if (!row) return [];
      const reply = row.effects[0]?.onSuccess;
      const hint = reply
        ? `↩ ${reply}`
        : row.effects.length
          ? "dom.update"
          : "No effects";
      const effects = row.effects.length ? row.effects.map(summary) : ["[]"];
      return [
        {
          i,
          hidden: String(i !== step.pass),
          id: row.message.id,
          hint,
          effects: effects.map((value, k) => ({ k, value })),
        },
      ];
    });
    return {
      index,
      capture,
      bubble,
      incoming: current(capture),
      outgoing: current(bubble),
      variants,
      name: name(c.level),
      last: index === pass.calls.length - 1,
      hasChild: index + 1 < pass.calls.length,
      detail: ["state", "state.board", "items[" + key + "]"][index],
    };
  });
  const plugins = pass.effects.map((effect, i) => {
    const target = jump(step.pass, "perform", i);
    return {
      target,
      active: current(target),
      label: effect.plugin + "." + effect.type,
    };
  });
  const executing = step.direction === "perform";
  return {
    levels,
    plugins,
    passes,
    empty: !plugins.length,
    module: executing ? "Plugin" : name(call.level),
    address: executing ? plugins[step.index].label : call.message.id,
    capture: step.direction === "capture",
    executing,
  };
}

walkthrough({
  template,
  initial: { key: "7", scenario: "save" } as Config,
  run,
  tabs: ["Input", "Effects", "App code", "Templates", "Framework"],
  configure({ id, event }, config) {
    if (id === "scenario")
      return { ...config, scenario: event!.value as Scenario };
    if (id === "child") return { ...config, key: event!.value! };
  },
  display({ config, result, verified }, step) {
    return {
      ...graph(result, step, config.key),
      status: verified ? "✓ Verified" : "Check failed",
      cards: result.rendered.map((card, index) => ({ ...card, index })),
    };
  },
  code({ result }, tab, step) {
    const info = source(result, step, tab);
    return { code: [info.source, info.focus] };
  },
});
