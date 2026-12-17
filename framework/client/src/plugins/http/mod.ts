import type { Message, Plugin, PluginContext } from "../../core/types.ts";
import { scopedResources } from "../scoped.ts";

export type Concurrency = "latest" | "first" | "parallel" | "queue";

export type HttpEffect =
  | {
      plugin: "http";
      type: "request";
      /** Local to the requesting child. Defaults to latest for the same ID. */
      id: string;
      concurrency?: Concurrency;
      /** Wait this many milliseconds before fetching. With latest, a new input restarts the delay. */
      debounce?: number;
      url: string;
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
      responseType?: "json" | "text";
      onSuccess: string;
      onError: string;
    }
  | { plugin: "http"; type: "cancel"; id: string };

export interface HttpPluginOptions {
  fetch?: typeof fetch;
}

export interface HttpPlugin extends Plugin<HttpEffect, any> {
  /** Busy request IDs. Siblings may have the same local ID. */
  pending(): string[];
  /** Includes delayed work, queued work and requests started by replies. */
  settled(): Promise<void>;
}

type RequestEffect = Extract<HttpEffect, { type: "request" }>;
type Job = { effect: RequestEffect; ctx: PluginContext<any> };
type Group = {
  active: Set<AbortController>;
  waiting: Job[];
  policy: Concurrency;
  source?: string;
};

export function createHttpPlugin(opts: HttpPluginOptions = {}): HttpPlugin {
  const doFetch = opts.fetch ?? ((...a) => globalThis.fetch(...a));
  const idle = new Set<() => void>();
  const groups = scopedResources<Group>((group) => {
    group.waiting.length = 0;
    for (const controller of group.active) controller.abort();
    group.active.clear();
    if (groups.empty) {
      for (const resolve of idle) resolve();
      idle.clear();
    }
  });

  async function request(
    effect: RequestEffect,
    signal: AbortSignal,
  ): Promise<Message> {
    try {
      const headers = { ...effect.headers };
      let body: BodyInit | undefined;
      if (effect.body !== undefined) {
        if (typeof effect.body === "string") body = effect.body;
        else {
          body = JSON.stringify(effect.body);
          headers["content-type"] ??= "application/json";
        }
      }
      const res = await doFetch(effect.url, {
        method: effect.method ?? "GET",
        headers,
        body,
        signal,
      });
      const data =
        effect.responseType === "text"
          ? await res.text()
          : await res.json().catch(() => null);
      return res.ok
        ? { id: effect.onSuccess, payload: { status: res.status, data } }
        : {
            id: effect.onError,
            payload: { status: res.status, error: res.statusText, data },
          };
    } catch (e) {
      return {
        id: effect.onError,
        payload: { error: e instanceof Error ? e.message : String(e) },
      };
    }
  }

  function start(group: Group, { effect, ctx }: Job) {
    const controller = new AbortController();
    const { signal } = controller;
    group.active.add(controller);
    const run = async () => {
      const reply = await request(effect, signal);
      if (signal.aborted) return;
      group.active.delete(controller);
      if (!group.active.size && !group.waiting.length)
        groups.remove(ctx, effect.id);
      // A reply may remove this child or cancel the rest of the queue.
      try {
        ctx.dispatch(
          reply,
          ctx.trace && {
            type: "response",
            label: effect.id,
            detail: {
              method: effect.method ?? "GET",
              status:
                (reply.payload as { status?: number }).status ??
                "network error",
            },
          },
        );
      } finally {
        if (!group.active.size) {
          const next = group.waiting.shift();
          if (next) start(group, next);
        }
      }
    };
    if (effect.debounce) {
      const timer = setTimeout(run, effect.debounce);
      signal.addEventListener("abort", () => clearTimeout(timer), {
        once: true,
      });
    } else void run();
  }

  return {
    name: "http",
    handle(effect, ctx) {
      const { id } = effect;
      if (effect.type === "cancel") return groups.remove(ctx, id);
      const policy = effect.concurrency ?? "latest";
      let group = groups.get(ctx, id);
      if (
        group &&
        (group.policy !== policy ||
          (effect.concurrency === undefined && group.source !== ctx.messageId))
      ) {
        ctx.diagnose?.({
          type: "resource-conflict",
          plugin: "http",
          scope: ctx.scope ?? "",
          id,
          previous: group.source,
          messageId: ctx.messageId,
        });
      }
      if (group && policy === "first") return;
      if (group && policy === "latest") {
        groups.remove(ctx, id);
        group = undefined;
      }
      if (!group) {
        group = {
          active: new Set(),
          waiting: [],
          policy,
          source: ctx.messageId,
        };
        groups.set(ctx, id, group);
      }
      const job = { effect, ctx };
      if (policy === "queue" && (group.active.size || group.waiting.length))
        group.waiting.push(job);
      else start(group, job);
    },
    pending: groups.ids,
    async settled() {
      while (!groups.empty)
        await new Promise<void>((resolve) => idle.add(resolve));
    },
    dispose: groups.dispose,
  };
}

export type { HttpEffector } from "./helpers.ts";
export { httpEffector } from "./helpers.ts";
