import "./help.css";
import { createApp, paintOnWrite } from "@pavlus/client";
import {
  createCanvasPlugin,
  createStorePlugin,
  DomPlugin,
} from "@pavlus/client/plugins";
import { type HelpState, help, initialState } from "../app/help/help.ts";

// The page /help/: the same kind of wiring as the cube's (main.ts).
export const app = createApp<HelpState>({
  app: paintOnWrite(help),
  plugins: {
    store: createStorePlugin<HelpState>(initialState()),
    dom: new DomPlugin(),
    canvas: createCanvasPlugin(),
  },
  mount: "#app",
});
