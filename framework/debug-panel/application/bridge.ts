import type { Plugin, Dispatch } from "@pavlus/client";
import type { Wire } from "./recording.ts";
import { exportTrace, importTrace } from "./recording.ts";
import { sample } from "./sample.ts";
import type { State } from "./model.ts";

type Port = {
  postMessage(v: unknown): void;
  disconnect(): void;
  onMessage: {
    addListener(fn: (data: Wire & { __pavlusNav?: boolean }) => void): void;
  };
  onDisconnect: { addListener(fn: () => void): void };
};
declare const chrome: {
  runtime?: { connect(opts: { name: string }): Port };
  devtools?: { inspectedWindow: { tabId: number } };
};
const runtime = typeof chrome !== "undefined" ? chrome.runtime : undefined;
const tabId =
  (typeof chrome !== "undefined" && chrome.devtools?.inspectedWindow.tabId) ||
  Number(new URLSearchParams(location.search).get("tab"));
export function createBridge(getState: () => State): Plugin {
  let port: Port | undefined,
    dispatch: Dispatch,
    retry = 0,
    probe = 0,
    done = false;
  // Same-origin local example hosts the real panel in a bottom dock.
  const embedded =
    !runtime && window.parent !== window && location.search === "?embed";
  function send(cmd: string, appId?: string, steps?: number, path?: string) {
    const data = {
      source: "__pavlus_panel__",
      cmd,
      appId,
      steps,
      ...(path !== undefined && { path }),
    };
    if (embedded) window.parent.postMessage(data, location.origin);
    else port?.postMessage(data);
  }
  function hello() {
    clearTimeout(probe);
    if (!port && !embedded) return;
    send("hello");
    probe = window.setTimeout(hello, 1500);
  }
  function connect() {
    if (done || !runtime || !tabId) return;
    port = runtime.connect({ name: "pavlus@" + tabId });
    port.onMessage.addListener(receive);
    port.onDisconnect.addListener(() => {
      port = undefined;
      if (done) return;
      dispatch({ id: "disconnect" });
      retry = window.setTimeout(connect, 900);
    });
    hello();
  }
  function receive(data: Wire & { __pavlusNav?: boolean }) {
    if (data?.__pavlusNav) {
      dispatch({ id: "reset" });
      hello();
      return;
    }
    if (data?.source !== "__pavlus_agent__") return;
    if ("apps" in data) clearTimeout(probe);
    dispatch({ id: "wire", payload: data });
  }
  function fromParent(e: MessageEvent) {
    if (e.origin === location.origin && e.source === window.parent)
      receive(e.data);
  }
  return {
    init(c) {
      dispatch = c;
    },
    handle(e) {
      switch (e.type) {
        case "connect":
          if (embedded) {
            window.addEventListener("message", fromParent);
            dispatch({ id: "tab", payload: "causality" });
            hello();
            return;
          }
          if (!runtime || !tabId) dispatch({ id: "demo" });
          else connect();
          return;
        case "hello":
          if (port || embedded) hello();
          else if (!runtime || !tabId) dispatch({ id: "demo" });
          return;
        case "playground":
          send(
            e.type,
            String(e.appId),
            Number(e.steps),
            typeof e.path === "string" ? e.path : undefined,
          );
          return;
        case "inspect":
        case "cancelInspect":
          send(e.type, String(e.appId));
          return;
        case "undo":
        case "redo":
          if (getState().mode !== "Live") return;
          for (let i = 0; i < (e.type === "undo" ? 1 : Number(e.steps)); i++)
            send(e.type, String(e.appId), Number(e.steps));
          return;
      }
    },
    dispose() {
      done = true;
      window.removeEventListener("message", fromParent);
      clearTimeout(retry);
      clearTimeout(probe);
      port?.disconnect();
    },
  };
}
export function createPanelIO(): Plugin {
  let example: ReturnType<typeof sample> | undefined;
  return {
    handle(effect, c) {
      const notify = (payload: string) => c({ id: "notice", payload });
      switch (effect.type) {
        case "noElement":
          notify("No tracked element selected");
          return;
        case "demo":
          c({ id: "example", payload: (example ??= sample()) });
          return;
        case "showWriter": {
          const pane =
            document.querySelector<HTMLElement>(".inspector .scroll");
          if (pane) pane.scrollTop = 0;
          return;
        }
        case "reveal": {
          const pane = document.querySelector<HTMLElement>(".rows");
          const row = pane?.querySelector<HTMLElement>(".chosen");
          if (row && pane) {
            const { top, bottom } = row.getBoundingClientRect();
            const bounds = pane.getBoundingClientRect();
            if (top < bounds.top || bottom > bounds.bottom)
              pane.scrollTop += top - bounds.top - pane.clientHeight / 3;
          }
          return;
        }
        case "copy":
          navigator.clipboard.writeText(String(effect.data)).then(
            () => notify("Copied JSON"),
            () => notify("Clipboard unavailable"),
          );
          return;
        case "open": {
          const picker = document.createElement("input");
          picker.type = "file";
          picker.accept = ".json,application/json";
          picker.onchange = async () => {
            try {
              const file = picker.files?.[0];
              if (!file) return;
              if (file.size > 32 * 1024 * 1024)
                throw Error("Trace exceeds 32 MB");
              const record = importTrace(await file.text());
              c({ id: "imported", payload: record });
            } catch (e) {
              notify((e as Error).message);
            }
          };
          picker.click();
          return;
        }
        case "saveTest":
        case "save": {
          try {
            const { record, keys, source, filename } = effect.data as {
              record: ReturnType<typeof sample>;
              keys: string;
              source: string;
              filename: string;
            };
            const test = effect.type === "saveTest";
            const blob = new Blob([test ? source : exportTrace(record, keys)], {
              type: test ? "text/plain" : "application/json",
            });
            if (blob.size > 32 * 1024 * 1024)
              throw Error(
                "Recording exceeds 32 MB. Clear the log and capture a shorter session.",
              );
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.download = test
              ? filename
              : record.info.name.replace(/[^a-z0-9_-]+/gi, "-") +
                ".pavlus-trace.json";
            a.href = url;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          } catch (e) {
            notify((e as Error).message);
          }
        }
      }
    },
  };
}
