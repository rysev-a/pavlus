import { lifetimeOf } from "@pavlus/devtools/scope";
import { debugInfo } from "@pavlus/devtools/dispatch";
import type { EffectOrigin, InputDispatch } from "@pavlus/devtools";
import type { Message, Plugin } from "../../core/types.ts";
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
  /** Expose in-flight request IDs under message.injected[registrationName]. */
  inject?: boolean;
  fetch?: typeof fetch;
  /** Optional development observer. Only used with a traced effect. */
  traceFetch?: (
    url: string,
    init: RequestInit,
    origin: EffectOrigin,
    send: typeof fetch,
  ) => Promise<Response>;
}

export interface HttpPlugin extends Plugin<HttpEffect> {
  /** Busy request IDs. Siblings may have the same local ID. */
  pending(): string[];
  /** Includes delayed work, queued work and requests started by replies. */
  settled(): Promise<void>;
}

type RequestEffect = Extract<HttpEffect, { type: "request" }>;
type Job = { effect: RequestEffect; dispatch: InputDispatch };
type Group = {
  active: Set<AbortController>;
  waiting: Job[];
  policy: Concurrency;
  source?: string;
};

export function createHttpPlugin(opts: HttpPluginOptions = {}): HttpPlugin {
  const doFetch = opts.fetch ?? ((...a) => globalThis.fetch(...a));
  const requests = opts.inject ? new Map<AbortController, string>() : undefined;
  const idle = new Set<() => void>();
  const groups = scopedResources<Group>((group) => {
    group.waiting.length = 0;
    for (const controller of group.active) {
      requests?.delete(controller);
      controller.abort();
    }
    group.active.clear();
    if (groups.empty) {
      for (const resolve of idle) resolve();
      idle.clear();
    }
  });

  async function request(
    effect: RequestEffect,
    signal: AbortSignal,
    origin?: EffectOrigin,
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
      const init = {
        method: effect.method ?? "GET",
        headers,
        body,
        signal,
      };
      const res =
        origin && opts.traceFetch
          ? await opts.traceFetch(effect.url, init, origin, doFetch)
          : await doFetch(effect.url, init);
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

  function start(group: Group, { effect, dispatch }: Job) {
    const controller = new AbortController();
    const { signal } = controller;
    group.active.add(controller);
    const run = async () => {
      requests?.set(controller, effect.id);
      const reply = await request(
        effect,
        signal,
        debugInfo(dispatch)?.trace?.origin,
      );
      requests?.delete(controller);
      if (signal.aborted) return;
      group.active.delete(controller);
      if (!group.active.size && !group.waiting.length)
        groups.remove(dispatch, effect.id);
      // A reply may remove this child or cancel the rest of the queue.
      try {
        dispatch(
          reply,
          debugInfo(dispatch)?.trace && {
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
    handle(effect, dispatch) {
      const { id } = effect;
      if (effect.type === "cancel") return groups.remove(dispatch, id);
      const policy = effect.concurrency ?? "latest";
      let group = groups.get(dispatch, id);
      if (
        group &&
        (group.policy !== policy ||
          (effect.concurrency === undefined &&
            group.source !== debugInfo(dispatch)?.messageId))
      ) {
        debugInfo(dispatch)?.diagnose?.({
          type: "resource-conflict",
          plugin: "http",
          scope: lifetimeOf(dispatch)?.scope ?? "",
          id,
          previous: group.source,
          messageId: debugInfo(dispatch)?.messageId,
        });
      }
      if (group && policy === "first") return;
      if (group && policy === "latest") {
        groups.remove(dispatch, id);
        group = undefined;
      }
      if (!group) {
        group = {
          active: new Set(),
          waiting: [],
          policy,
          source: debugInfo(dispatch)?.messageId,
        };
        groups.set(dispatch, id, group);
      }
      const job = { effect, dispatch };
      if (policy === "queue" && (group.active.size || group.waiting.length))
        group.waiting.push(job);
      else start(group, job);
    },
    ...(requests && { injectMessage: () => [...requests.values()] }),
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
