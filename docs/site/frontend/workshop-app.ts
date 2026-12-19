import type { AppFn, Effect } from "@pavlus/client";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { sourceTokens, listing } from "../scripts/highlight.ts";

const actions = [
  [
    "Form submit",
    "Browser",
    "frontend/form.pavlus",
    "@submit",
    "The form binds submit to createUser. Pavlus reads the name and city fields.",
  ],
  [
    "Send event",
    "WebSocket",
    "frontend/client.js",
    "startLive({",
    "Pavlus Live sends createUser, its field values and a sequence number to /live.",
  ],
  [
    "Validate",
    "Node.js",
    "backend/users.ts",
    "const name =",
    "The pure handler trims both fields and returns a parameterized query or a validation notice.",
  ],
  [
    "Insert row",
    "PostgreSQL",
    "backend/users.ts",
    "INSERT INTO",
    "PostgreSQL assigns an ID. The pg plugin dispatches users.created with the same request ID.",
  ],
  [
    "Send list",
    "Node.js",
    "backend/users.ts",
    "const blocks =",
    "The handler reads the latest 20 users and sends a rendered list to every open browser. Only the sender gets a form reset.",
  ],
  [
    "Update UI",
    "Browser",
    "frontend/users.pavlus",
    "for user",
    "Pavlus Live replaces the users region. The workshop plugin reports the request ID after paint.",
  ],
].map(([title, layer, file, target, detail], index) => ({
  title,
  layer,
  file,
  target,
  detail,
  index,
  number: String(index + 1).padStart(2, "0"),
}));

const start = "docker compose up";
const poll = () => time.setTimeout("poll", 900, "poll");
const nextStep = () => time.setTimeout("replay", 520, "advance");
type Sources = Record<string, string>;
type Operation =
  | { action: "open" }
  | { action: "save"; queue: string[]; all: boolean }
  | { action: "command"; command: string };
type Result = {
  error?: string;
  output?: string;
  saved?: Sources;
  running: boolean;
  logs: string;
  offset: number;
  generation: number;
};
type Line = { id: number; text: string; log: boolean };
export type State = {
  starters: Sources;
  saved: Sources;
  drafts: Sources;
  current: string;
  target: string;
  step: number;
  request: string;
  replay: "follow" | "trace" | null;
  local: boolean;
  visible: boolean;
  mounted: boolean;
  pending: Operation | null;
  running: boolean;
  restart: boolean;
  disconnected: boolean;
  generation: number;
  offset: number;
  history: Line[];
  command: string;
  feedback: string;
};

export function initial(starters: Sources): State {
  return {
    starters,
    saved: {},
    drafts: starters,
    current: actions[0].file,
    target: actions[0].target,
    step: 0,
    request: "",
    replay: null,
    local: false,
    visible: true,
    mounted: false,
    pending: null,
    running: false,
    restart: false,
    disconnected: false,
    generation: 0,
    offset: 0,
    history: [],
    command: "",
    feedback: "",
  };
}

const dirty = (s: State, file: string) =>
  s.drafts[file] !== (s.saved[file] ?? s.starters[file]);
const changed = (s: State) =>
  Object.keys(s.drafts).some((file) => dirty(s, file));

export function select(s: State) {
  const files = Object.keys(s.starters);
  const count = Object.keys(s.saved).length;
  const complete = count === files.length;
  const enabled = s.local && !s.pending;
  const text = s.drafts[s.current];
  const hot = s.target
    ? text.split("\n").findIndex((line) => line.includes(s.target))
    : -1;
  const starting =
    s.pending?.action === "command" && s.pending.command === start;
  return {
    steps: actions.map((action) => ({
      ...action,
      active: String(action.index === s.step),
    })),
    detail: actions[s.step].detail,
    request: s.request && "rid " + s.request,
    mode: s.local ? "Local workspace" : "Source preview",
    local: s.local,
    hideInstructions: !s.local || s.running,
    running: s.running,
    offline: !s.running,
    previewUrl: "http://127.0.0.1:5208/?run=" + s.generation,
    count: count + " / " + files.length,
    complete,
    groups: ["frontend", "backend"].map((dir) => ({
      dir,
      entries: files
        .filter((file) => file.startsWith(dir + "/"))
        .map((file) => {
          const edited = dirty(s, file);
          const saved = file in s.saved;
          return {
            file,
            saved,
            edited,
            selected: String(file === s.current),
            title:
              file +
              (edited ? " · Unsaved edits" : saved ? " · Saved" : " · Starter"),
            name: file.split("/")[1],
            kind: file.endsWith(".pavlus")
              ? "PV"
              : file.split(".").pop()!.toUpperCase(),
          };
        }),
    })),
    current: s.current,
    // Hydration adopts the static textarea. Its live value is set by the first paint.
    source: s.mounted ? text : "",
    lines: sourceTokens(s.current, text).map((tokens, index) => ({
      index,
      hot: index === hot,
      tokens: tokens.map(({ c, t }, i) => ({
        index: i,
        cls: c ? "tk-" + c : "",
        text: t,
      })),
    })),
    locked: !enabled,
    cannotReset: !enabled || text === s.starters[s.current],
    cannotSave: !enabled || text === s.saved[s.current],
    cannotSaveAll: !enabled || (complete && !changed(s)),
    cannotStart: !enabled || !complete || changed(s),
    cannotManage: !enabled || !s.running,
    save: s.current in s.saved ? "Save file" : "Create file",
    saveAll: !complete
      ? "Create all files"
      : changed(s)
        ? "Save all"
        : "All files saved",
    start: s.running ? "Restart" : "Run backend",
    backend: starting
      ? "Starting…"
      : s.disconnected
        ? "Disconnected"
        : !s.running
          ? "Stopped"
          : s.restart
            ? "Restart to apply"
            : "Running",
    setup: listing("Terminal", "npm ci\nnpm run docs:dev"),
    history: s.history.map((line) => ({
      ...line,
      tokens: line.text.startsWith("$ ")
        ? listing("Terminal", line.text)
        : null,
    })),
    command: s.command,
    feedback: s.feedback,
  };
}

function append(history: Line[], text: string, log = false) {
  const id = (history.at(-1)?.id ?? 0) + 1;
  return [...history.slice(-99), { id, text: text.trimEnd() + "\n", log }];
}

const update = (patch: Partial<State>) => store.merge(patch);
const post = (body: { action: string; [key: string]: unknown }) =>
  http.request({
    id: body.action,
    url: "/__orbit",
    method: "POST",
    body,
    concurrency: "first",
    onSuccess: body.action + ".done",
    onError: body.action + ".failed",
  });

// Serialize writes and keep status requests from racing a command.
function begin(s: State, pending: Operation): Effect[] {
  const file = pending.action === "save" ? pending.queue[0] : "";
  const request = file
    ? post({
        action: "save",
        file,
        content: s.drafts[file],
        previous: s.saved[file],
      })
    : post(pending);
  return [
    time.cancel("poll"),
    http.cancel("status"),
    update({ ...s, pending, feedback: "" }),
    request,
  ];
}

function finish(s: State): Effect[] {
  return [
    update({ ...s, pending: null }),
    ...(s.running && s.visible ? [poll()] : []),
  ];
}

function received(s: State, data: Result): State {
  const fresh = s.generation !== data.generation || s.running !== data.running;
  const length = data.offset - (fresh ? 0 : s.offset);
  let history = s.history;
  if (length > 0) history = append(history, data.logs.slice(-length), true);
  if (data.output) history = append(history, data.output);
  return {
    ...s,
    history,
    running: data.running,
    generation: data.generation,
    offset: data.offset,
    request: fresh ? "" : s.request,
    replay: fresh ? null : s.replay,
    disconnected: false,
  };
}

function reply(s: State, payload: unknown, failed: boolean): Effect[] {
  const { data, error } = payload as { data?: Result; error?: string };
  const valid = data && typeof data.running === "boolean";
  const next = valid ? received(s, data) : s;
  if (failed || !valid || data.error) {
    const message = data?.error ?? error ?? "Workshop is unavailable.";
    return finish({
      ...next,
      feedback: message.split("\n")[0],
      history: append(next.history, message),
    });
  }
  const op = s.pending;
  switch (op?.action) {
    case "open":
      return finish({
        ...next,
        saved: data.saved ?? {},
        drafts: { ...s.starters, ...data.saved },
        history: append(
          next.history,
          "output/orbit-workshop/ · Type help for commands.",
        ),
      });
    case "save": {
      const [file, ...queue] = op.queue;
      const saved = { ...s.saved, [file]: s.drafts[file] };
      const progress = { ...next, saved, restart: next.running };
      if (queue.length) return begin(progress, { ...op, queue });
      if (op.all || !(file in s.saved)) {
        const missing = Object.keys(s.starters).find(
          (name) => !(name in saved),
        );
        if (!missing)
          return finish({
            ...progress,
            command: start,
            history: append(
              next.history,
              "Ready. Type docker compose up or choose Run backend.",
            ),
          });
        if (s.current === file)
          return finish({ ...progress, current: missing, target: "" });
      }
      return finish(progress);
    }
    case "command":
      if (op.command === start && next.running)
        return finish({
          ...next,
          restart: false,
          history: append(next.history, "Listening on http://127.0.0.1:5208"),
        });
      return finish(next);
    default:
      return [];
  }
}

function showStep(index: number, follow = true): Partial<State> {
  const { file, target } = actions[index];
  return follow ? { step: index, current: file, target } : { step: index };
}

export const handle: AppFn<State> = (m, s) => {
  switch (m.id) {
    case "environment":
      return m.payload
        ? begin({ ...s, local: true, mounted: true }, { action: "open" })
        : [
            update({
              mounted: true,
              history: append(
                [],
                "Open the local workshop to create files and run the backend.",
              ),
            }),
          ];
    case "jump":
      return [
        time.cancel("replay"),
        update({ ...showStep(Number(m.payload)), replay: null }),
      ];
    case "choose":
      return [
        time.cancel("replay"),
        update({ current: String(m.payload), target: "", replay: null }),
      ];
    case "interrupt":
      return s.replay ? [time.cancel("replay"), update({ replay: null })] : [];
    case "previewed": {
      if (!s.running) return [];
      const { request, reduced, editing } = m.payload as {
        request: string;
        reduced: boolean;
        editing: boolean;
      };
      const follow = !editing && !changed(s);
      return [
        time.cancel("replay"),
        update({
          ...showStep(reduced ? actions.length - 1 : 0, follow),
          request,
          replay: reduced ? null : follow ? "follow" : "trace",
        }),
        ...(reduced ? [] : [nextStep()]),
      ];
    }
    case "advance": {
      if (!s.replay) return [];
      const last = s.step + 1 === actions.length - 1;
      return [
        update({
          ...showStep(s.step + 1, s.replay === "follow"),
          replay: last ? null : s.replay,
        }),
        ...(last ? [] : [nextStep()]),
      ];
    }
    case "visibility": {
      const visible = Boolean(m.payload);
      return [
        update({ visible }),
        ...(visible
          ? s.running && !s.pending
            ? [poll()]
            : []
          : [time.cancel("poll"), http.cancel("status")]),
      ];
    }
    case "poll":
      return s.running && s.visible && !s.pending
        ? [post({ action: "status" })]
        : [];
    case "status.done":
    case "status.failed": {
      if (s.pending || !s.running || !s.visible) return [];
      const data = (m.payload as { data?: Result }).data;
      if (m.id === "status.failed" || !data)
        return [update({ disconnected: true }), poll()];
      if (
        !s.disconnected &&
        data.running &&
        data.generation === s.generation &&
        data.offset === s.offset
      )
        return [poll()];
      return finish(received(s, data));
    }
    case "open.done":
    case "save.done":
    case "command.done":
    case "open.failed":
    case "save.failed":
    case "command.failed":
      if (m.id.split(".")[0] !== s.pending?.action) return [];
      return reply(s, m.payload, m.id.endsWith(".failed"));
  }

  if (!s.local || s.pending) return [];
  switch (m.id) {
    case "edit":
    case "reset": {
      const text =
        m.id === "reset" ? s.starters[s.current] : (m.event?.value ?? "");
      return [update({ drafts: { ...s.drafts, [s.current]: text } })];
    }
    case "save":
    case "create": {
      const all = m.id === "create";
      const queue = (all ? Object.keys(s.drafts) : [s.current]).filter(
        (file) => s.drafts[file] !== s.saved[file],
      );
      return queue.length ? begin(s, { action: "save", queue, all }) : [];
    }
    case "typeCommand":
      return [update({ command: m.event?.value ?? "" })];
    case "submit":
    case "start":
    case "query":
    case "stop": {
      const command =
        m.id === "submit"
          ? s.command.trim() || "help"
          : { start, query: "psql", stop: "docker compose stop" }[m.id];
      let history = append(s.history, "$ " + command);
      if (command === "help")
        return [
          update({
            command: "",
            history: append(
              history,
              "ls · docker compose up · psql · docker compose stop",
            ),
          }),
        ];
      if (command === start) {
        if (changed(s)) {
          const feedback = "Save your edits before starting the backend.";
          return [update({ feedback, history: append(history, feedback) })];
        }
        history = append(history, "Starting PostgreSQL and Node.js…");
      }
      return begin(
        { ...s, history, command: "" },
        { action: "command", command },
      );
    }
    default:
      return [];
  }
};
