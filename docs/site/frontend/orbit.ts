import { viewOf, type AppFn } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import type { OrbitData } from "../scripts/orbit.ts";
import { sourceTokens } from "../scripts/highlight.ts";
import { mountComponent } from "../shared/mount.ts";
import { connectDiagram } from "./orbit-links.ts";
import template from "./orbit.pavlus";

const traces: OrbitData = JSON.parse(
  document.getElementById("orbit-traces")!.textContent!,
);
type State = {
  step: number;
  action: keyof OrbitData;
  like: boolean;
  save: boolean;
  speed: number;
  playing: boolean;
  data: boolean;
};
const initial: State = {
  step: 0,
  action: "like",
  like: false,
  save: false,
  speed: 1,
  playing: false,
  data: false,
};
const click = 4;
const last = traces.like.sources.length - 1;

// Scrubbing replays a transaction against its starting values. Only a new
// click commits the displayed result as the starting point of the next trace.
function visible(s: State) {
  return {
    like: s.step === last && s.action === "like" ? !s.like : s.like,
    save: s.step === last && s.action === "save" ? !s.save : s.save,
  };
}

function select(s: State) {
  const { step, action, data, playing } = s;
  const trace = traces[action];
  const { packet, effect, query } = trace;
  const { like, save } = visible(s);
  const patches = trace.patches[Number(s[action])];
  const shared = patches.Alex.length > 0;
  const verb =
    action === "like"
      ? s.like
        ? "Unlike"
        : "Like"
      : s.save
        ? "Unsave"
        : "Save";
  function count(blocks: typeof patches.Mira) {
    const n = blocks.reduce((sum, block) => sum + block.patches.length, 0);
    return n === 1 ? "1 patch" : n + " patches";
  }
  const lessons = [
    [
      "Start one Node.js server",
      "Use createServerApp from @pavlus/server. Register HTTP and WebSocket on one port and pass the PostgreSQL query function to Orbit’s live plugin. Each connection gets its own session.",
      "HTTP  /     ·     WebSocket  /live",
      {
        plugins: ["http", "ws", "live"],
        browsers: ["Mira", "Alex"],
        sessions: 2,
      },
    ],
    [
      "Store one reaction per person",
      "Use createPostgresPlugin to run schema.sql. The key combines post, person and kind so Mira can like and save independently. A second click removes that reaction.",
      "Post 1213   ·   Mira 2   ·   Alex 1",
      {
        table: "reactions",
        primaryKey: ["post", "who", "kind"],
        post: packet.key,
        likes: 7 + Number(s.like),
      },
    ],
    [
      "Compile the feed on the server",
      "Write a keyed loop in feed.pavlus. Compile it once and cache the view. Render the post model to HTML for the first visit and keep the view for later comparisons.",
      "for p in posts key p.id",
      {
        view: "feed",
        posts: [
          {
            id: packet.key,
            liked: s.like,
            likes: 7 + Number(s.like),
            saved: s.save,
          },
        ],
      },
    ],
    [
      "Connect the existing HTML",
      "Call startLive() in the browser. It opens /live and sends the URL and HTML fingerprint. When they match, the server can reuse the page and send no replacement blocks.",
      "Browser  →  /live  →  Session",
      {
        send: { id: "join", url: "/", version: "<HTML fingerprint>" },
        receive: { ready: true, blocks: [] },
      },
    ],
    [
      "Bind the " + verb + " button",
      "Pass p.id as the event key. The browser sends the action and post ID. The server checks that this button exists in Mira’s rendered feed and gets her identity from the session.",
      "@click=" + action + "(p.id)",
      packet,
    ],
    [
      "Route the message to a child",
      "Load the posts module on demand and attach it to the session. Dispatch posts." +
        action +
        ". Pavlus removes the parent prefix before calling the child with its local message and state.",
      "posts." + action + "  →  " + action,
      {
        id: action,
        payload: { key: packet.key, values: {} },
        state: { viewer: 2 },
      },
    ],
    [
      "Return an effect from posts",
      "Keep the handler pure. Return a scene change containing a parameterized query. " +
        (shared
          ? "A like can change the count for everyone viewing this post."
          : "Set privateTo to Mira’s ID so a bookmark stays in her own sessions."),
      "message + state  →  effects",
      effect,
    ],
    [
      "Run the query in PostgreSQL",
      "Let the live plugin execute the query via the PostgreSQL plugin. " +
        (s[action]
          ? "Delete the existing reaction."
          : "Insert the reaction if it is missing.") +
        " Refresh the affected sessions only after the write succeeds.",
      "reactions  ·  " + (s[action] ? "DELETE" : "INSERT") + "  ·  " + action,
      query,
    ],
    [
      "Compare the two feed models",
      "Read the feed again for each affected viewer. Run the compiled diff against that viewer’s previous model. " +
        (shared
          ? "Mira’s button and count change. Alex only needs the count."
          : "Mira’s bookmark changes. Alex’s session receives no update."),
      "diff(previous, next)  →  patches",
      patches,
    ],
    [
      shared ? "Update the count, keep the draft" : "Keep the bookmark private",
      shared
        ? "The browser finds the text anchor and changes the count in place. Alex’s draft stays in the same textarea. Try Save to compare."
        : "Only Mira’s bookmark class changes. Alex’s count and draft stay untouched. Try Like to send a public update.",
      "Mira  ·  " +
        count(patches.Mira) +
        "     Alex  ·  " +
        count(patches.Alex),
      patches,
    ],
  ] as const;
  const [title, detail, outcome, example] = lessons[step];
  const source = trace.sources[step];
  const path = source.file.replace("../../framework/", "framework/");
  const file = path.startsWith("framework/")
    ? path
    : "applications/orbit/" + path;
  const code = data ? JSON.stringify(example, null, 2) : source.code;
  const node = (
    key: string,
    name: string,
    label: string,
    at: number[],
    icon: string,
  ) => ({
    key,
    name,
    detail: label,
    step: at[0],
    icon,
    on: String(at.includes(step)),
  });
  return {
    step,
    action,
    speed: s.speed,
    position: step + 1,
    total: last + 1,
    first: step === 0,
    last: step === last,
    title,
    detail,
    outcome,
    phase:
      step < click
        ? "Build   /   " + String(step + 1).padStart(2, "0")
        : "Trace   /   " + verb,
    status:
      step === last
        ? shared
          ? "Both feeds updated"
          : "Only Mira’s feed updated"
        : step < click
          ? "Node.js  ·  Pavlus"
          : "posts." + action + "  ·  #1213",
    play: playing ? "Pause" : step === last ? "Replay" : "Play",
    playIcon: playing ? "M3 2h4v12H3zm6 0h4v12H9z" : "M3 1l12 7-12 7z",
    nodes: [
      node(
        "socket",
        "Live session",
        "/live",
        [0, 3],
        "M6 4h12v6H6zM6 14h12v6H6zM9 7h.2M9 17h.2",
      ),
      node(
        "posts",
        "Posts module",
        "posts." + action,
        [5, 6],
        "m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16",
      ),
      node(
        "db",
        "PostgreSQL",
        "reactions",
        [7, 1],
        "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
      ),
      node(
        "feed",
        "Feed view",
        "feed.pavlus",
        [8, 2],
        "M3 4h18v16H3zM3 9h18M8 9v11",
      ),
    ],
    miraOn: step === click || step === last,
    alexOn: shared && step === last,
    likes: 7 + Number(like),
    likeWord: like ? "Liked" : "Like",
    saveWord: save ? "Saved" : "Save",
    liked: String(like),
    saved: String(save),
    likeOn: action === "like",
    saveOn: action === "save",
    likeLabel: like ? "Unlike post" : "Like post",
    sourceOn: String(!data),
    dataOn: String(data),
    file: path.replace("framework/client/src/", "") + " · " + source.from,
    link:
      "https://github.com/rysev-a/pavlus/blob/main/" +
      file +
      "#L" +
      source.from,
    lines: sourceTokens(data ? "JSON" : file, code).map((line, index) => ({
      index,
      number: (data ? 1 : source.from) + index,
      tokens: line.map(({ c, t }, index) => ({
        index,
        cls: c ? "tk-" + c : "",
        text: t,
      })),
    })),
  };
}

const handle: AppFn<State> = (m, s) => {
  const update = (patch: Partial<State>) => store.merge(patch);
  const stop = (step: number) => [
    time.cancel("orbit"),
    update({ step, playing: false }),
  ];
  const run = (patch: Partial<State>) => [
    time.cancel("orbit"),
    update({ ...patch, playing: true }),
    time.setInterval("orbit", 3200 / (patch.speed ?? s.speed), "tick"),
  ];
  switch (m.id) {
    case "like":
    case "save":
      return run({ ...visible(s), action: m.id, step: click });
    case "jump":
      return stop(Number(m.payload));
    case "seek":
      return stop(Number(m.event?.value) - 1);
    case "previous":
      return stop(Math.max(0, s.step - 1));
    case "next":
      return stop(Math.min(last, s.step + 1));
    case "reset":
      return [time.cancel("orbit"), update({ ...initial, speed: s.speed })];
    case "source":
    case "data":
      return [update({ data: m.id === "data" })];
    case "speed": {
      const speed = Number(m.event?.value);
      return s.playing ? run({ speed }) : [update({ speed })];
    }
    case "toggle":
      return s.playing
        ? stop(s.step)
        : run({ step: s.step === last ? 0 : s.step });
    case "tick":
      return !s.playing
        ? []
        : s.step + 1 >= last
          ? stop(last)
          : [update({ step: s.step + 1 })];
    default:
      return [];
  }
};
const root = document.getElementById("orbit-demo")!;
mountComponent(root, initial, viewOf(template, { select })!, handle, [
  "connectors",
  connectDiagram(root),
]);
