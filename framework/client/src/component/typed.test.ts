import { expect, test } from "vitest";
import {
  createApp,
  defineHandlers,
  Component,
  type Diagnostic,
  type EffectOf,
  type MessageOf,
} from "../../main.ts";
import { type HttpEffect, httpEffector as http } from "../plugins/http/mod.ts";
import {
  type StoreEffect,
  storeEffector as store,
} from "../plugins/store/mod.ts";
import { type WsEffect, wsEffector as ws } from "../plugins/ws/mod.ts";
import { type TimeEffect, timeEffector as time } from "../plugins/time/mod.ts";

type Events = {
  load: string;
  loaded: { data: string };
  failed: void;
  tick: void;
};
type Effects = HttpEffect | StoreEffect | WsEffect | TimeEffect;
const handler = defineHandlers<Events, { base: string }, Effects>({
  load({ payload }, state) {
    return [
      http.request({
        id: "list",
        url: state.base + payload.toLowerCase(),
        onSuccess: "loaded",
        onError: "failed",
      }),
    ];
  },
  loaded({ payload }) {
    return [store.set("name", payload.data, { onSuccess: "tick" })];
  },
  failed() {
    return [];
  },
  tick() {
    return [
      time.setTimeout("poll", 1000, "tick"),
      ws.subscribe({ topic: "events", onMessage: "loaded" }),
    ];
  },
});

test("typed handlers run in the ordinary core, and reject invalid messages, effects and callbacks at compile time", () => {
  const engine = createApp({
    app: handler,
    getState: () => ({ base: "/api/" }),
    plugins: {},
  });
  engine.dispatch({ id: "failed" });
  expect(
    handler({ id: "load", payload: "A" }, { base: "/api/" }),
  ).toMatchObject([{ url: "/api/a" }]);
  if (false) {
    // @ts-expect-error unknown ID
    engine.dispatch({ id: "laod" });
    // @ts-expect-error wrong payload
    engine.dispatch({ id: "load", payload: 42 });
    // @ts-expect-error missing payload
    engine.dispatch({ id: "loaded" });
    // @ts-expect-error unknown effect
    engine.perform({ plugin: "http", type: "requset" });
    engine.perform(
      // @ts-expect-error invalid callback
      http.request({
        id: "x",
        url: "/",
        onSuccess: "loadde",
        onError: "failed",
      }),
    );
    // @ts-expect-error invalid subscription target
    engine.perform(ws.subscribe({ topic: "x", onMessage: "missing" }));
    // @ts-expect-error invalid store callback
    engine.perform(store.set("name", "ok", { onSuccess: "bad" }));
    const edit = (draft: { base: string }) => {
      draft.base = "/api";
    };
    engine.perform(store.update(edit, { onSuccess: "tick" }));
    // @ts-expect-error invalid recipe callback
    engine.perform(store.update(edit, { onSuccess: "bad" }));
    // @ts-expect-error required field
    const invalid: MessageOf<Events> = { id: "load" };
    // @ts-expect-error invalid timer callback
    const timer: EffectOf<Events, Effects> = time.now("unknown");
    void [invalid, timer];
  }
  engine.dispose();
});

test("diagnostics distinguish missing handlers from an intentional empty result or a wildcard", () => {
  class Page extends Component {
    ignore() {
      return [];
    }
    ["task.*"]() {
      return [];
    }
  }
  const diagnostics: Diagnostic[] = [];
  const engine = createApp({
    app: new Page(),
    plugins: {},
    onDiagnostic: (e) => diagnostics.push(e),
  });
  for (const id of ["ignore", "task.done", "laoded"]) engine.dispatch({ id });
  expect(diagnostics).toEqual([
    { type: "unhandled-message", messageId: "laoded" },
  ]);
  engine.dispose();
});

test("a missing reply handler reports the originating effect but never its payload", () => {
  class Card extends Component {
    save() {
      return [
        http.request({
          id: "save",
          url: "/cards",
          body: "sensitive",
          onSuccess: "saevd",
          onError: "failed",
        }),
      ];
    }
  }
  class Board extends Component {
    children = { card: { component: new Card() } };
  }
  const diagnostics: Diagnostic[] = [];
  const engine = createApp({
    app: new Board(),
    plugins: {
      http: {
        handle(e, ctx) {
          ctx({ id: e.onSuccess, payload: e.body });
        },
      },
    },
    onDiagnostic: (event) => diagnostics.push(event),
  });
  engine.dispatch({ id: "card.save" });
  expect(diagnostics).toEqual([
    {
      type: "unhandled-message",
      messageId: "card.saevd",
      source: {
        plugin: "http",
        type: "request",
        scope: "card",
        messageId: "card.save",
        id: "save",
      },
    },
  ]);
  engine.dispose();
});
