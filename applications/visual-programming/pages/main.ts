import "./styles.css";

// The application is pure; everything that touches the world is a plugin:
// the page (dom: also the wheel, the drags and the size of the board), the
// plot (svg), the clock (time), the saved graph (storage), the keyboard
// (document), and the address (router: the exercises live at their own URLs).
import { createApp, paintOnWrite } from "@pavlus/client";
import {
  createDocumentPlugin,
  createLocalStoragePlugin,
  createRouterPlugin,
  createStorePlugin,
  createSvgPlugin,
  createTimePlugin,
  DomPlugin,
} from "@pavlus/client/plugins";
import { Editor, type EdState, initialState } from "../modules/plot/editor.ts";

const store = createStorePlugin<EdState>(initialState());

export const app = createApp<EdState>({
  app: paintOnWrite(new Editor()),
  plugins: {
    store,
    dom: new DomPlugin(),
    svg: createSvgPlugin(),
    time: createTimePlugin(),
    localstorage: createLocalStoragePlugin(),
    document: createDocumentPlugin(),
    router: createRouterPlugin(),
  },
  mount: "#app",
});

if (import.meta.env?.DEV) {
  (globalThis as Record<string, unknown>).pavlus = { app, store };
}
