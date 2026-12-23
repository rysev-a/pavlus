import "../examples/list-updates/main.ts";
import { viewOf } from "@pavlus/client";
import chart from "../../benchmarks/dashboard/dashboard.pavlus";
import { mountComponent } from "../shared/mount.ts";
import { handle, initial, select, type State } from "./performance-app.ts";
import { sectionRouter } from "./section-router.ts";
import template from "./timings.pavlus";

const page = mountComponent(
  document.querySelector("#benchmarks")!,
  initial,
  viewOf(template, {
    select: (state: State) => ({ ...select(state), chart }),
  })!,
  handle,
);
sectionRouter((hash) => page?.dispatch({ id: "workload", payload: hash }));
