import { declaredReplies } from "@pavlus/devtools/scope";
// Type-only imports keep optional browser plugins out of the component bundle.
import type { DirectDomEffect } from "./direct/mod.ts";
import type {
  AudioEffect,
  Canvas3dEffect,
  CanvasEffect,
  DocumentEffect,
  DomEffect,
  GeolocationEffect,
  HttpEffect,
  LocalStorageEffect,
  LogEffect,
  RouterEffect,
  ServiceWorkerEffect,
  StoreEffect,
  SvgEffect,
  TimeEffect,
  VideoEffect,
  WsEffect,
} from "./mod.ts";

type Builtin =
  | AudioEffect
  | CanvasEffect
  | Canvas3dEffect
  | DocumentEffect
  | DomEffect
  | DirectDomEffect
  | GeolocationEffect
  | HttpEffect
  | LocalStorageEffect
  | LogEffect
  | RouterEffect
  | ServiceWorkerEffect
  | StoreEffect
  | SvgEffect
  | TimeEffect
  | VideoEffect
  | WsEffect;

// Distribute over the variants, including optional fields. A new string reply
// field in any builder's effect type must also be declared here.
type ReplyKey<E> = E extends unknown
  ? keyof {
      [
        K in keyof E as K extends "replyTo" | `on${string}`
          ? E[K] extends string | undefined
            ? K
            : never
          : never
      ]: true;
    }
  : never;
type ReplyFields = {
  [P in Builtin["plugin"]]: Record<
    ReplyKey<Extract<Builtin, { plugin: P }>>,
    true
  >;
};

const fields: ReplyFields = {
  audio: { onSuccess: true, onError: true, onChange: true, onEnded: true },
  canvas: { onSuccess: true, onError: true, onChange: true, onFrame: true },
  canvas3d: { onError: true },
  document: { onSuccess: true, onError: true, onMessage: true },
  dom: { onMounted: true, onSuccess: true },
  geolocation: { onSuccess: true, onError: true, onChange: true },
  http: { onSuccess: true, onError: true },
  localstorage: { onSuccess: true },
  logger: {},
  router: { onChange: true },
  serviceworker: {
    onSuccess: true,
    onError: true,
    onMessage: true,
    onChange: true,
  },
  store: { onSuccess: true },
  svg: { onMounted: true, onError: true, onSuccess: true },
  time: { replyTo: true },
  video: { onSuccess: true, onError: true, onChange: true },
  ws: { onOpen: true, onClose: true, onMessage: true, onError: true },
};
const byPlugin = new Map(
  Object.entries(fields).map(([name, replies]) => [name, Object.keys(replies)]),
);
// Preserve the original conventions for app-defined plugins.
const custom = [
  "replyTo",
  "onSuccess",
  "onError",
  "onOpen",
  "onMessage",
  "onClose",
  "onChange",
];
export function replyFields(plugin: string): readonly string[] {
  return declaredReplies(plugin) ?? byPlugin.get(plugin) ?? custom;
}
