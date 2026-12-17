import {
  createApp,
  Component,
  type Message,
  type Plugin,
} from "@pavlus/client";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import {
  createPavlusDebug,
  type DebugHost,
  type HelloMsg,
} from "../agent/pavlus-debug-agent.ts";
import { ingest } from "./recording.ts";

/** Record a fresh example through the same app, agent and protocol as a live session. */
export function sample() {
  let hello!: HelloMsg;
  let receive!: (e: { data: unknown }) => void;
  const host: DebugHost = {
    addEventListener(_, fn) {
      receive = fn;
    },
    postMessage(msg: any) {
      if (msg.type === "hello") hello = msg;
    },
    setTimeout(fn) {
      fn();
    },
    performance,
  };
  class Card extends Component<any> {
    save(m: Message, s: any) {
      return [
        http.request({
          id: "save",
          url: "/cards/" + s.id,
          method: "POST",
          body: { title: m.payload },
          onSuccess: "saved",
          onError: "failed",
        }),
      ];
    }
    saved(m: Message) {
      return [
        store.merge(
          { title: (m.payload as any).title, status: "Saved" },
          { onSuccess: "paint" },
        ),
      ];
    }
    paint(_m: Message, s: any) {
      return [
        {
          plugin: "dom",
          type: "update",
          patches: [{ op: "text", id: "title", text: s.title }],
        },
      ];
    }
  }
  class Board extends Component {
    children = { card: { component: new Card(), each: "cards", tag: "Card" } };
  }
  class Project extends Component {
    children = {
      toolbar: { component: () => [], tag: "Toolbar" },
      board: { component: new Board(), key: "board", tag: "Board" },
    };
  }
  const root = new Project();
  const agent = createPavlusDebug({ app: root, name: "Project board" }, host);
  const state = createStorePlugin({
    board: {
      cards: {
        7: { id: 7, title: "Sketch", status: "Draft" },
        8: { id: 8, title: "Layout", status: "Draft" },
      },
    },
  });
  const pending: (() => void)[] = [];
  const plugins: Plugin<any, any>[] = [
    { name: "dom", handle() {} },
    {
      name: "http",
      handle(e, c) {
        pending.push(() =>
          c.dispatch(
            { id: String(e.onSuccess), payload: e.body },
            { type: "response", label: String(e.id), detail: { status: 200 } },
          ),
        );
      },
    },
    state,
    agent.plugin,
  ];
  agent.watch(plugins);
  const app = createApp({ app: root, plugins, onStep: agent.onStep });
  app.dispatch({
    id: "board.card.7.save",
    payload: "Wireframes",
    ctx: { request: "save-7" },
  });
  app.dispatch({
    id: "board.card.8.save",
    payload: "Layout review",
    ctx: { request: "save-8" },
  });
  // The second save finishes first. Use the actual callbacks supplied to HTTP.
  pending[1]();
  pending[0]();
  receive({ data: { source: "__pavlus_panel__", cmd: "hello" } });
  app.dispose();
  const record = ingest([], hello)[0];
  return { ...record, info: { ...record.info, name: "Project board" } };
}
