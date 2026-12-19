import { readFileSync } from "node:fs";
import { sample } from "../../../framework/debug-panel/application/sample.ts";
import { isolate } from "../../../framework/debug-panel/application/causality.ts";
import {
  generateTest,
  testDraft,
} from "../../../framework/debug-panel/application/generate.ts";
import {
  causeIndex,
  importTrace,
  maskKeys,
  messageKey,
  type Step,
} from "../../../framework/debug-panel/application/recording.ts";
import { listing } from "./highlight.ts";

// Positions are cells in a three-column diagram. A link can skip intermediate
// calls in a recording, but only a registration gets a dashed line.
type Stop = {
  cell: number;
  role: string;
  label: string;
  detail: string;
  data: unknown;
  from?: number;
  registration?: boolean;
  tone: "message" | "effect" | "input";
};
export type Tour = { name: string; stops: Stop[] };
const trace = (name: string) =>
  importTrace(
    readFileSync(
      new URL("../devtools/" + name + ".json", import.meta.url),
      "utf8",
    ),
  ).steps;

function boardTour(step: Step): Tour {
  const name = "Card " + step.message.id.split(".")[2];
  const notes = [
    "Project receives a fully qualified message. Its context travels with the request.",
    "Board removes the outer prefix and uses the card key to choose a child.",
    "Card sees only save and its own state. The payload supplies the new title.",
    "Card returns one HTTP request. Its success and failure messages are local.",
    "Board adds the card key to each callback. The request ID stays the same.",
    "Project adds the board prefix. The HTTP plugin can now send a reply back to this exact card.",
  ];
  return {
    name,
    stops: step.visits!.map((visit, index) => {
      const incoming = visit.kind === "in";
      return {
        cell: [0, 1, 2, 5, 4, 3][index],
        role:
          ["Project", "Board", name, name, "Board", "Project"][index] +
          (incoming ? " · in" : " · out"),
        label: incoming ? visit.message.id : String(visit.effects[0].onSuccess),
        data: incoming
          ? index === 2
            ? { message: visit.message, state: visit.state }
            : visit.message
          : visit.effects[0],
        detail: notes[index],
        tone: incoming ? "message" : "effect",
        from: index ? index - 1 : undefined,
      };
    }),
  };
}

function find(steps: Step[], id: string, runtime?: string) {
  const step = steps.find(
    (s) => s.message.id === id && (!runtime || s.runtime?.startsWith(runtime)),
  );
  if (!step) throw new Error("Missing DevTools example step " + id);
  return step;
}

function inventoryTours(): Tour[] {
  const steps = trace("inventory");
  const {
    input,
    effects: [request],
  } = find(steps, "edit");
  const loaded = find(steps, "loaded");
  const [write, mount] = loaded.effects;
  const mounted = find(steps, "editor.mounted");
  const [focus, timer] = mounted.effects;
  const stock = find(steps, "stockChanged");
  const subscribe = find(steps, "connected").effects[0];
  return [
    {
      name: "Edit product",
      stops: [
        {
          cell: 0,
          tone: "input",
          role: "DOM · click",
          label: "edit",
          data: input,
          detail:
            "The listener on Edit product dispatches edit. Compare the clicked target with the element that owns the listener.",
        },
        {
          cell: 1,
          from: 0,
          tone: "effect",
          role: "HTTP",
          label: request.summary,
          data: request.detail,
          detail:
            "The handler requests product 7 and names the two possible replies. Select the effect to see the URL and callbacks.",
        },
        {
          cell: 2,
          from: 1,
          tone: "message",
          role: "HTTP · response",
          label: "loaded",
          data: loaded.message.payload,
          detail:
            "The response supplies the category. The handler also reads the current product name from the store.",
        },
        {
          cell: 5,
          from: 2,
          tone: "effect",
          role: "Store",
          label: write.summary,
          data: write.detail,
          detail:
            "The first effect writes the draft and category. Select it in Details to inspect the two changes.",
        },
        {
          cell: 4,
          from: 2,
          tone: "effect",
          role: "DOM",
          label: mount.summary,
          data: {
            target: mount.detail.target,
            onMounted: mount.detail.onMounted,
          },
          detail:
            "The second effect mounts the editor. It shares a parent with the store write and changes no state.",
        },
        {
          cell: 3,
          from: 4,
          tone: "message",
          role: "DOM · callback",
          label: "editor.mounted",
          data: mounted.message,
          detail:
            "The editor exists. This message starts two independent effects. Try Isolate flow, then select either branch.",
        },
        {
          cell: 6,
          from: 5,
          tone: "effect",
          role: "DOM",
          label: focus.summary,
          data: focus.detail,
          detail:
            "Focus moves to the name field. This branch ends here. It never schedules a timer.",
        },
        {
          cell: 7,
          from: 5,
          tone: "effect",
          role: "Timer",
          label: timer.summary,
          data: timer.detail,
          detail:
            "The timer schedules a hint after 650 ms. Saving or cancelling the edit can cancel this pending effect.",
        },
        {
          cell: 8,
          from: 7,
          tone: "message",
          role: "Timer · callback",
          label: "hint",
          data: find(steps, "hint").effects[0].detail,
          detail:
            "The timer fired in this run. Its hint message changes the status and asks for a repaint.",
        },
      ],
    },
    {
      name: "Add stock",
      stops: [
        {
          cell: 0,
          tone: "message",
          role: "WebSocket · open",
          label: "connected",
          data: find(steps, "connected").message,
          detail:
            "At startup, the open socket dispatches connected. The application can now register a stock listener.",
        },
        {
          cell: 1,
          from: 0,
          tone: "effect",
          role: "Listener",
          label: subscribe.summary,
          data: subscribe.detail,
          detail:
            "The subscription maps incoming stock frames to stockChanged. The dashed link marks who registered the listener.",
        },
        {
          cell: 3,
          tone: "effect",
          role: "Click · restock",
          label: "ws.send",
          data: find(steps, "restock").effects[0].detail,
          detail:
            "Add stock sends a command. A frame that follows could also come from a different user, so the trace leaves this branch separate.",
        },
        {
          cell: 2,
          from: 1,
          registration: true,
          tone: "input",
          role: "Socket · stock",
          label: "ws.message",
          data: stock.input,
          detail:
            "The socket delivers a new input. Its registeredBy value identifies the subscription even after other messages have run.",
        },
        {
          cell: 5,
          from: 3,
          tone: "message",
          role: "Inventory",
          label: "stockChanged",
          data: stock.message,
          detail:
            "The server sends the new quantity. The handler uses that value instead of incrementing a local counter.",
        },
        {
          cell: 4,
          from: 4,
          tone: "effect",
          role: "Store · 12 → 13",
          label: "store.merge",
          data: stock.effects[0].changes?.rows[0],
          detail:
            "The write replaces 12 with 13. Select stock in the write history to find this flow again.",
        },
      ],
    },
  ];
}

function orbitTour(steps: Step[], isLike: boolean): Tour {
  const action = find(steps, isLike ? "posts.like" : "posts.save");
  const query = find(steps, "database.query").effects[0];
  const response = find(steps, "rows");
  const render = find(steps, "view.diff");
  const source = steps[0];
  const patch = (
    tab: string,
    cell: number,
    from: number,
    detail: string,
  ): Stop => {
    const step = find(steps, "applyBlock", tab);
    return {
      cell,
      from,
      role: step.runtime!,
      label: "dom.patch",
      tone: "effect",
      data: step.effects[0].detail,
      detail,
    };
  };
  const stops: Stop[] = [
    {
      cell: 0,
      role: source.runtime!,
      tone: "input",
      label: "ws.send",
      data: { input: source.input, effect: source.effects[0].summary },
      detail:
        "A click sends an action over the current socket. The tab number identifies this connection for the recording.",
    },
    {
      cell: 1,
      from: 0,
      role: "Node.js · socket",
      tone: "message",
      label: "ws.message",
      data: find(steps, "ws.message").message,
      detail:
        "The server receives the matching frame. The Live plugin routes it to the action handler for this viewer.",
    },
    {
      cell: 2,
      from: 1,
      role: "Node.js · action",
      tone: "message",
      label: action.message.id,
      data: action.message,
      detail: isLike
        ? "User 2 likes a post. The server will refresh the post for other viewers too."
        : "User 1 saves a post. The handler limits this refresh to the current user.",
    },
    {
      cell: 5,
      from: 2,
      role: "Node.js · reactions",
      tone: "effect",
      label: query.summary,
      data: query.detail,
      detail:
        "This database call writes a reaction. Inspect its operation, table and parameter count. Parameter values stay private.",
    },
    {
      cell: 4,
      from: 3,
      role: "PostgreSQL",
      tone: "input",
      label: "rows",
      data: response.message.ctx,
      detail:
        "The database returns one row. The timing belongs to this query in this recording. Additional reads prepare the views.",
    },
    {
      cell: 3,
      from: 4,
      role: "Node.js · sender",
      tone: "message",
      label: "view.diff",
      data: render.message,
      detail:
        "The server computes the sender’s updated view after reading the data. Use Causes in the full recording to inspect the contributing reads.",
    },
    patch(
      isLike ? "Tab 2" : "Tab 1",
      6,
      5,
      isLike
        ? "The sender sees the updated reaction. Follow the other branch from rows to find the second browser."
        : "Only the sender receives this patch. Open What next? on the write to check where the branch ends.",
    ),
  ];
  if (isLike)
    stops.push(
      {
        cell: 7,
        from: 4,
        role: "Node.js · other viewer",
        tone: "message",
        label: "live.refresh",
        data: { viewer: find(steps, "live.refresh").note },
        detail:
          "The same write also schedules a refresh for User 1. This branch runs alongside the sender’s update.",
      },
      patch(
        "Tab 1",
        8,
        7,
        "After a separate render and a WebSocket reply, the other browser patches its page. Compare this with Save post.",
      ),
    );
  return { name: isLike ? "Like post" : "Save post", stops };
}

export function devtoolsExamples(readme: string) {
  const recording = sample();
  const draft = testDraft(
    recording,
    isolate(causeIndex(recording), messageKey(recording.steps[0])),
  );
  const test = generateTest(recording, draft, maskKeys);
  const orbit = trace("orbit");
  const split = orbit.findIndex((s, i) => i > 0 && s.message.id === "send");
  const plugin = readme.match(/~~~ts\n([\s\S]*?)\n~~~/)?.[1];
  if (!plugin || split < 0) throw Error("Incomplete DevTools examples");
  const source = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8").trim();
  const posts = source("../../../applications/orbit/server/modules/posts.ts");
  const reaction = posts.match(
    /    case "save":[\s\S]*?(?=\n    case "share":)/,
  )?.[0];
  const counter = source("../frontend/extension-check.ts").match(
    /class Counter extends[\s\S]*?\n}/,
  )?.[0];
  if (!counter || !reaction) throw Error("Missing counter or Orbit example");
  const tours = {
    board: recording.steps.slice(0, 2).map(boardTour),
    inventory: inventoryTours(),
    orbit: [
      orbitTour(orbit.slice(0, split), true),
      orbitTour(orbit.slice(split), false),
    ],
  };
  return {
    data: JSON.stringify(tours).replaceAll("<", "\\u003c"),
    counter: listing("extension-check.ts", counter),
    reaction: listing("posts.ts", reaction.replace(/^    /gm, "")),
    observer: listing(
      "runtime.ts",
      source("../../../applications/orbit/debug/runtime.ts"),
    ),
    test: listing(test.filename, test.source),
    filename: test.filename,
    plugin: listing("plugin.ts", plugin),
    inventoryCommand: listing("Terminal", "npm run debug:example"),
  };
}
