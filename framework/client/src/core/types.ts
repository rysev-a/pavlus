// The types moved to @pavlus/core (they are the contract both sides share).
// This shim keeps the relative imports inside the frontend package —
// `from "../core/types.ts"` — working unchanged.
export * from "@pavlus/core/types";
export type { AppFn, StatefulPlugin, PluginMap } from "@pavlus/devtools/host";
