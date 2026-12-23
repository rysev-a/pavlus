import "../editor/styles.css";
import "../editor/design.css";
import "../editor/kit.css";
import "../../../docs/site/frontend/syntax.css";

import "../editor/templates/flow-studio/flow-studio.css";
import "../editor/templates/visual-builder/visual-builder.css";
import "./styles.css";
import { createApp, paintOnWrite } from "@pavlus/client";
import {
  createDocumentPlugin,
  createHttpPlugin,
  createRouterPlugin,
  createStorePlugin,
  createSvgPlugin,
  createTimePlugin,
  DomPlugin,
} from "@pavlus/client/plugins";
import { createExportPlugin } from "../editor/export.ts";
import { createFilesPlugin } from "../editor/files.ts";
import { createRandomPlugin } from "../editor/random.ts";
import { createThemePlugin, initialLook, LOOK_KEY } from "../editor/theme.ts";
import {
  type AppState,
  initialState,
  app as shell,
  startLook,
} from "../app/app.ts";
import { createAppThemePlugin } from "./app-theme.ts";
import { createWorkspace } from "./workspace.ts";

// The application code (the shell and the two editors) is pure. Everything that
// touches the outside world is a plugin, wired here: the address bar is the
// router, the data is on the server (HTTP), and the project the editors save is
// the workspace (their `storage` plugin, answered by the server); the document
// and the dom plugin do the rest of the small browser things.
const { storage, workspace } = createWorkspace({ base: "/api" });

/** the colour theme the person chose last time, else the dark one of Flow Studio */
function savedLook() {
  try {
    return localStorage.getItem(LOOK_KEY) ? initialLook() : startLook();
  } catch {
    return startLook();
  }
}

export const store = createStorePlugin<AppState>(initialState(savedLook()));

export const app = createApp<AppState>({
  app: paintOnWrite(shell),
  plugins: {
    store,
    dom: new DomPlugin(),
    router: createRouterPlugin(),
    http: createHttpPlugin(),
    time: createTimePlugin(),
    svg: createSvgPlugin(),
    files: createFilesPlugin(),
    theme: createThemePlugin(),
    random: createRandomPlugin(),
    export: createExportPlugin(),
    "app-theme": createAppThemePlugin(),
    document: createDocumentPlugin(),
    localstorage: storage,
    workspace,
  },
  mount: "#app",
});

if (import.meta.env?.DEV) {
  (globalThis as Record<string, unknown>).pavlus = { app, store };
}
