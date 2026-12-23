import { createApp, type View } from "@pavlus/client";
import type { StepListener } from "@pavlus/devtools";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { Counter, initial, type Count } from "./counter.ts";
import { createReportPlugin, withReport } from "./report.ts";

export function startCounter(
  mount: Element,
  view: View<Count>,
  onStep?: StepListener,
) {
  const counter = new Counter(view);
  const app = { view, dispatch: withReport(counter.dispatch) };
  return createApp<Count>({
    mount,
    app,
    plugins: {
      store: createStorePlugin(initial),
      dom: new DomPlugin({ document: mount.ownerDocument }),
      report: createReportPlugin((count) => console.log(count)),
    },
    onStep,
  });
}
