import type { HttpEffect } from "./mod.ts";

type Of<T extends HttpEffect["type"]> = Extract<HttpEffect, { type: T }>;

/** Builders for http effects. */
export interface HttpEffector {
  /**
   * Requests share a concurrency policy within the same child and ID.
   * The default is latest. Replies as messages `onSuccess` / `onError`.
   */
  request<const O extends Omit<Of<"request">, "plugin" | "type">>(
    options: O,
  ): { plugin: "http"; type: "request" } & O;
  /** Cancels all running, delayed and queued requests with this local ID. A cancelled request never replies. */
  cancel(id: string): Of<"cancel">;
}

/**
 * ```ts
 * import { httpEffector as http } from "@pavlus/client/plugins/http";
 *
 * return [http.request({ id: "users", url: "/api/users", onSuccess: "loaded", onError: "failed" })];
 * ```
 */
export const httpEffector: HttpEffector = {
  request: (options) => ({ plugin: "http", type: "request", ...options }),
  cancel: (id) => ({ plugin: "http", type: "cancel", id }),
};
