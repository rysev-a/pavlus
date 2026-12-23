import { randomBytes } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { LiveFrame } from "@pavlus/client/live";
import type { Effect, Message, Dispatch } from "@pavlus/core";
import {
  httpEffector as http,
  parseCookies,
  type ServerPlugin,
  type SqlQuery,
  sql,
  wsEffector as ws,
} from "@pavlus/server";
import type { Query } from "./database.ts";
import {
  feature,
  Invalid,
  initial,
  type Result,
  route,
  Session,
  type State,
} from "./domain.ts";
import { model } from "./models.ts";
import { type PhotoRequest, photoRequest } from "./photos.ts";
import { bound, changes, documentOf, regions } from "./render.ts";

type Connection = {
  conn: string;
  root: Session;
  state: State;
  prev?: ReturnType<typeof regions>;
  queue: Promise<void>;
  pending: number;
  refreshing: boolean;
  resume?: string;
};
type Packet = {
  id: string;
  event?: string;
  key?: unknown;
  values?: Record<string, string>;
  seq?: number;
  url?: string;
  version?: string;
  pop?: boolean;
  resume?: string;
};
const account = (value: string | undefined) =>
  /^(?:[1-9]|1[0-2])$/.test(value ?? "") ? Number(value) : 1;
const headers = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "referrer-policy": "same-origin",
};
export interface LiveTrace {
  viewer(conn: string, id: number): void;
  mark(id: string, effects?: Effect[], viewer?: number): void;
  queue(target: object): void;
  refresh(
    target: object,
    conn: string,
    work: () => Promise<void>,
  ): Promise<void>;
}
export function livePlugin(query: Query, debug?: LiveTrace): ServerPlugin {
  const clients = new Map<string, Connection>();
  // The browser echoes the last frame it applied. Reuse a view only when
  // both ends agree on that exact revision. Never replay a pending write.
  const parked = new Map<
    string,
    { state: State; prev: Connection["prev"]; expires: number }
  >();
  const timer = setInterval(() => {
    for (const [key, old] of parked)
      if (old.expires <= Date.now()) parked.delete(key);
  }, 5000).unref();
  let sendMessage: Dispatch;
  const presence = () =>
    new Set([...clients.values()].map((c) => c.state.viewer));
  const send = (c: Connection, frame: LiveFrame) => {
    if (clients.has(c.conn))
      sendMessage({ id: "live.response", payload: ws.send(frame, c.conn) });
  };
  function run(c: Connection, work: () => Promise<void>) {
    c.pending++;
    c.queue = c.queue
      .then(async () => {
        if (clients.has(c.conn)) await work();
      })
      .catch((e) => {
        console.error(e);
        sendMessage({
          id: "live.response",
          payload: ws.close(1011, "Please reconnect", c.conn),
        });
      })
      .finally(() => {
        c.pending--;
      });
  }
  function refresh(except: string, only?: number[]) {
    for (const c of clients.values()) {
      if (
        !c.prev ||
        c.conn === except ||
        (only && !only.includes(c.state.viewer))
      )
        continue;
      debug?.queue(c);
      if (c.refreshing) continue;
      c.refreshing = true;
      run(c, async () => {
        c.refreshing = false;
        if (debug) await debug.refresh(c, c.conn, () => render(c, {}));
        else await render(c, {});
      });
    }
  }
  async function render(
    c: Connection,
    frame: Partial<LiveFrame>,
    version?: string,
  ) {
    const { page, viewer } = c.state;
    if (page.area === "messages" && page.id) {
      await query(
        sql`update letters set seen=true where recipient=${viewer} and sender=${page.id} and not seen`,
      );
      debug?.mark("letters.seen", [], viewer);
    }
    await c.root.activate(feature(page));
    const m = await model(query, c.state, presence());
    const next = regions(m);
    const blocks = changes(next, c.prev, version);
    debug?.mark("view.diff", [], viewer);
    c.prev = next;
    if (blocks.length || Object.keys(frame).length) {
      c.resume = randomBytes(16).toString("base64url");
      send(c, {
        blocks,
        title: m.title + " · Orbit",
        plugins: m.plugins,
        resume: c.resume,
        ...frame,
      });
    }
  }
  async function processPacket(c: Connection, p: Packet) {
    if (p.id === "join" && !c.prev) {
      debug?.mark("join", [], c.state.viewer);
      c.state.page = route(p.url);
      if (p.resume) {
        const old = parked.get(p.resume);
        if (
          old &&
          old.expires > Date.now() &&
          old.state.viewer === c.state.viewer &&
          old.state.page.url === c.state.page.url
        ) {
          parked.delete(p.resume);
          c.state = old.state;
          c.prev = old.prev;
        }
      }
      await render(c, { ready: true }, p.version);
      refresh(c.conn);
      return;
    }
    if (!c.prev) throw new Invalid("Open the page first.");
    if (p.id === "navigate") {
      debug?.mark("navigate", [], c.state.viewer);
      c.state = { ...c.state, page: route(p.url), local: initial() };
      await render(c, {
        scroll: true,
        url: p.pop ? undefined : c.state.page.url,
      });
      return;
    }
    if (
      p.id !== "event" ||
      typeof p.event !== "string" ||
      !bound(c.prev, p.event, p.key)
    )
      throw new Invalid("This item changed. Please try again.");
    const values = p.values ?? {};
    if (
      typeof values !== "object" ||
      Object.values(values).some((v) => typeof v !== "string")
    )
      throw new Invalid("Invalid form.");
    const [effect] = await c.root.event(
      c.state,
      p.event,
      {
        key: p.key,
        values,
      },
      debug
        ? (id, effects) => debug.mark(id, effects, c.state.viewer)
        : undefined,
    );
    if (!effect || effect.plugin !== "scene")
      throw new Invalid("Action unavailable.");
    const result = effect.result as Result;
    if (effect.query) {
      const changed = await query(effect.query as SqlQuery);
      if (!changed.rowCount) throw new Invalid("This item already changed.");
      refresh(c.conn, result.privateTo);
    }
    if (result.url)
      c.state = { ...c.state, page: route(result.url), local: initial() };
    if (result.local) c.state.local = { ...c.state.local, ...result.local };
    if (result.track !== undefined) c.state.track = result.track;
    await render(c, {
      notice: result.notice,
      reset: result.reset,
      ack: p.seq,
      url: result.url,
      scroll: !!result.url,
    });
  }
  async function serve(m: Message) {
    const req = m.payload as {
      path: string;
      query: Record<string, string>;
      cookies: Record<string, string>;
      headers: Record<string, string>;
    };
    const viewer = account(req.cookies.orbit);
    if (req.path === "/upload" || req.path.startsWith("/media/file-"))
      return photoRequest(m.payload as PhotoRequest, viewer, query);
    const page = route(req.path + "?" + new URLSearchParams(req.query));
    const online = presence();
    online.add(viewer);
    const data = await model(query, { page, viewer, local: initial() }, online);
    const status = data.view === "empty" ? 404 : 200;
    const html = documentOf(data);
    if (/\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
      return http.respond({
        status,
        body: gzipSync(html, { level: 3 }),
        headers: {
          ...headers,
          "content-type": "text/html; charset=utf-8",
          "content-encoding": "gzip",
          vary: "Accept-Encoding",
        },
      });
    }
    return http.respond({ status, html, headers });
  }
  return {
    init(dispatch) {
      sendMessage = dispatch;
    },
    handle(effect: Effect, dispatch) {
      const m = effect.message as Message;
      const conn = String(effect.ctx?.connId);
      if (m.id === "http.request") {
        const respond = (payload: Effect) =>
          dispatch({ id: "live.response", ctx: effect.ctx, payload });
        serve(m)
          .then(respond)
          .catch((e) => {
            if (e instanceof Invalid) respond(http.text(e.message, 400));
            else {
              console.error(e);
              respond(http.text("Orbit could not load this page.", 500));
            }
          });
      } else if (m.id === "ws.open") {
        const cookie = (m.payload as { headers: { cookie?: string } }).headers
          .cookie;
        const viewer = account(parseCookies(cookie ?? "").orbit);
        debug?.viewer(conn, viewer);
        clients.set(conn, {
          conn,
          root: new Session(),
          state: { page: route("/"), viewer, local: initial() },
          queue: Promise.resolve(),
          pending: 0,
          refreshing: false,
        });
      } else if (m.id === "ws.close") {
        const c = clients.get(conn);
        if (c?.resume && c.prev && !c.pending) {
          if (parked.size >= 128) parked.delete(parked.keys().next().value!);
          parked.set(c.resume, {
            state: c.state,
            prev: c.prev,
            expires: Date.now() + 30000,
          });
        }
        clients.delete(conn);
        refresh(conn);
      } else if (m.id === "ws.message") {
        const c = clients.get(conn);
        if (!c) return;
        if (c.pending >= 32) {
          dispatch({
            id: "live.response",
            payload: ws.close(1013, "Slow down", conn),
          });
          return;
        }
        run(c, async () => {
          let p: Packet;
          try {
            p = JSON.parse((m.payload as { data: string }).data);
            if (!p || typeof p !== "object") throw new Error();
          } catch {
            send(c, { blocks: [], notice: "Invalid request." });
            return;
          }
          try {
            await processPacket(c, p);
          } catch (e) {
            if (!(e instanceof Invalid)) throw e;
            send(c, { blocks: [], notice: e.message, ack: p.seq });
          }
        });
      }
    },
    dispose() {
      clearInterval(timer);
      clients.clear();
      parked.clear();
    },
  };
}
