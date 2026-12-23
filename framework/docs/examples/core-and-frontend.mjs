// Run with Node from the workspace. Print observations so fixes remain visible
// instead of making today's behavior a requirement.
import { readFileSync } from "node:fs";
import { createApp, namespace } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import { canvasEffector as canvas } from "@pavlus/client/plugins/canvas";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import {
  createTimePlugin,
  timeEffector as time,
} from "@pavlus/client/plugins/time";

function cardBoundary() {
  const board = {
    title: "Board",
    items: { 7: { title: "Sketch" }, 8: { title: "Draft" } },
  };
  const options = { each: "items", scope: "#/4" };
  for (const effect of [
    store.set("title", "Saved"),
    store.update((draft) => {
      draft.title = "Saved";
    }),
  ]) {
    const state = createStorePlugin(board);
    const app = createApp({
      app: namespace("card", () => [effect], options),
      plugins: { store: state },
    });
    app.dispatch({ id: "card.7.rename" });
    console.log(effect.type, state.getState());
    app.dispose();
  }

  const card = namespace(
    "card",
    (msg) => {
      console.log("Child received", msg);
      return [canvas.frames("animate", "tick")];
    },
    options,
  );
  const payload = { prev: 10, next: 20, currency: "EUR" };
  console.log(
    "Parent received",
    card({ id: "card.7.compare", payload }, board),
  );
}

function queueAndLifetime() {
  const state = createStorePlugin({ count: 0 });
  const seen = [];
  const failure = new Error("Example plugin failed");
  const app = createApp({
    app({ id }) {
      seen.push(id);
      if (id !== "save") return [];
      return [
        store.set("count", 1, { onSuccess: "changed" }),
        { plugin: "example", type: "fail" },
      ];
    },
    plugins: {
      store: state,
      example: {
        handle() {
          throw failure;
        },
      },
    },
  });
  try {
    app.dispatch({ id: "save" });
  } catch (error) {
    if (error !== failure) throw error;
  }
  console.log("After failure", [...seen], state.getState());
  app.dispatch({ id: "refresh" });
  console.log("After refresh", seen);
  app.perform(store.set("count", 2));
  console.log("Direct write", state.getState());
  app.dispose();
  app.perform(store.set("count", 3));
  console.log("After disposal", state.getState());
}

function timerPayload() {
  let fire;
  const app = createApp({
    app: ({ id, payload }) =>
      id === "edit" ? [time.setTimeout("save", 300, "saveNow", payload)] : [],
    plugins: { time: createTimePlugin({ setTimeout: (callback) => (fire = callback) }) },
    onStep(message) {
      if (message.id === "saveNow") console.log("Timer reply", message);
    },
  });
  app.dispatch({ id: "edit", payload: { cardId: 7 } });
  fire();
  app.dispose();
}

function keyedRows() {
  const view = compileToView(
    "ul\n  for row in rows key row.id\n    li {row.name}",
  );
  let keys = 0;
  let names = 0;
  const row = (id, name = "Row " + id) => ({
    get id() {
      keys++;
      return id;
    },
    get name() {
      names++;
      return name;
    },
  });
  const rows = Array.from({ length: 1000 }, (_, i) => row(i + 1));
  const edited = rows.with(1, row(2, "Mira"));
  const moved = [rows.at(-1), ...edited.slice(0, -1)];
  const cases = {
    unchanged: rows,
    shallowCopy: rows.slice(),
    edit: edited,
    moveAndEdit: moved,
    moveAndEditAllCopied: moved.map((r) => row(r.id, r.name)),
  };
  console.table(
    Object.entries(cases).map(([scenario, next]) => {
      keys = names = 0;
      const patches = view.diff({ rows }, { rows: next });
      return {
        scenario,
        keys,
        names,
        patches: patches.map((p) => p.op).join(", "),
      };
    }),
  );
  const duplicate = { rows: [row(1), row(1)] };
  for (const [phase, run] of [
    ["render", () => view.render(duplicate)],
    ["diff", () => view.diff({ rows: [] }, duplicate)],
  ]) {
    try {
      run();
      console.log(phase, "accepted duplicate key 1");
    } catch (error) {
      console.log(phase, error.message);
    }
  }
}

function firstTemplate() {
  const readme = readFileSync(
    new URL("../../client/README.md", import.meta.url),
    "utf8",
  );
  const source = readme.match(/^```pavlus\r?\n([\s\S]*?)^```/m)?.[1];
  if (!source) throw new Error("Missing README template");
  compileToView(source);
  console.log("Compiled the first README template.");
}

cardBoundary();
queueAndLifetime();
timerPayload();
keyedRows();
firstTemplate();
