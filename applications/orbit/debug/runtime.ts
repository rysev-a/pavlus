import { startLive } from "@pavlus/client/live";
import { observeLive } from "../../../framework/debug-panel/fullstack/browser.ts";

startLive(undefined, "/live", observeLive());
