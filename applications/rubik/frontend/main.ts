import "./styles.css";
import { createApp, paintOnWrite } from "@pavlus/client";
import {
  createCanvas3dPlugin,
  createCanvasPlugin,
  createStorePlugin,
  createTimePlugin,
  DomPlugin,
} from "@pavlus/client/plugins";
import { initialState, rubik, type RubikState } from "../app/app.ts";

// a finger can be joined by a second one, a mouse cannot
const controls = matchMedia("(pointer: coarse)").matches ? "fingers" : "beside";

// The application code is pure. The outside world is plugins, wired here:
// the DOM, the state, the clock, and the canvases (the 3D plugin draws
// through the plain canvas plugin).
const canvas = createCanvasPlugin();
export const app = createApp<RubikState>({
  app: paintOnWrite(rubik),
  plugins: {
    store: createStorePlugin<RubikState>(initialState(controls)),
    dom: new DomPlugin(),
    time: createTimePlugin(),
    canvas,
    canvas3d: createCanvas3dPlugin(canvas),
  },
  mount: "#app",
});
