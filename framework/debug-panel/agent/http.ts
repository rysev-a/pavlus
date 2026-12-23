import type { EffectOrigin } from "@pavlus/devtools";
import type { Step } from "../application/recording.ts";

type TraceFetch = (
  url: string,
  init: RequestInit,
  origin: EffectOrigin,
  send: typeof fetch,
) => Promise<Response>;
const token = (o: EffectOrigin) => o.seq + "." + o.index;
const valid = (s: unknown): s is string =>
  typeof s === "string" && /^[a-zA-Z][\w.-]{0,63}$/.test(s);
export function httpObserver(base?: string) {
  const pending = new Map<string, string>();
  const fetchTrace: TraceFetch = async (url, init, origin, send) => {
    const page = new URL(base ?? location.href);
    if (new URL(url, page).origin !== page.origin) return send(url, init);
    const id = token(origin);
    const headers = new Headers(init.headers);
    headers.set("x-pavlus-trace", id);
    const res = await send(url, { ...init, headers });
    const raw = res.headers.get("x-pavlus-trace");
    if (raw && raw.length <= 6000 && !res.redirected) {
      if (pending.size >= 256) pending.delete(pending.keys().next().value!);
      pending.set(id, raw);
    }
    return res;
  };
  function consume(
    origin: EffectOrigin,
    appId: string,
    cause: string,
    sequence: () => number,
    time: number,
  ) {
    const id = token(origin);
    const raw = pending.get(id);
    pending.delete(id);
    if (!raw) return;
    try {
      const data = JSON.parse(
        atob(raw.replaceAll("-", "+").replaceAll("_", "/")),
      );
      if (data.token !== id) return;
      if (data.truncated) return { steps: [], cause, truncated: true };
      const plugins = data.plugins;
      if (
        plugins !== undefined &&
        (!Array.isArray(plugins) ||
          plugins.length > 32 ||
          !plugins.every(valid))
      )
        return;
      const links = new Map<string, string>();
      const steps: Step[] = [];
      let response: string | undefined;
      if (!Array.isArray(data.calls) || data.calls.length > 32) return;
      for (const call of data.calls) {
        if (
          !valid(call.id) ||
          !Number.isSafeInteger(call.seq) ||
          !Array.isArray(call.effects) ||
          call.effects.length > 32
        )
          return;
        const seq = sequence();
        const parent = links.get(call.parent) ?? cause;
        const step: Step = {
          type: "step",
          appId,
          time,
          seq,
          runtime: "Node.js",
          ...(steps.length === 0 &&
            plugins?.length && { serverPlugins: plugins }),
          cause: parent,
          note: [
            valid(call.route) ? call.route : "",
            call.error ? "Error" : "",
            Number.isFinite(call.ms) ? call.ms + " ms" : "",
          ]
            .filter(Boolean)
            .join(" · "),
          message: {
            id: call.id,
            payload: {
              route: call.route,
              elapsedMs: call.ms,
              rows: call.rows,
              error: call.error,
            },
          },
          effects: [],
        };
        for (const [index, e] of call.effects.entries()) {
          if (!valid(e.plugin) || !valid(e.type)) return;
          const uid = appId + ":" + seq + ":" + index;
          links.set(call.seq + "." + index, uid);
          if (e.plugin === "http" && e.type === "respond") response = uid;
          step.effects.push({
            uid,
            time,
            plugin: e.plugin,
            type: e.type,
            summary: typeof e.summary === "string" ? e.summary : e.type,
            detail: e.detail ?? {},
          });
        }
        steps.push(step);
      }
      if (response) return { steps, cause: response };
    } catch {
      /* A broken diagnostic header must never affect application replies. */
    }
  }
  return { fetchTrace, consume };
}
