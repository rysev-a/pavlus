import type { Labels } from "./labels.ts";
import type { ComponentFn, View } from "@pavlus/client";

export const sections = [
  { id: "elements", title: "Elements", path: "/" },
  { id: "blocks", title: "Blocks", path: "/blocks" },
  { id: "templates", title: "Templates", path: "/templates" },
] as const;

export type Section = (typeof sections)[number]["id"];
type Demo = {
  view: View;
  initial: object;
  dispatch: ComponentFn;
  present?: (state: any, labels: Labels) => object;
};
const modules = import.meta.glob<Demo>("./{elements,blocks,templates}/*.ts", {
  eager: true,
  import: "default",
});

const entries: Record<Section, [keyof Labels, string, string][]> = {
  elements: [
    [
      "button",
      "Button",
      "Toggle a follow action or mark a favorite. Each button exposes its pressed state.",
    ],
    [
      "avatars",
      "Avatar group",
      "Stack illustrated profiles and expand the remaining names with a single button.",
    ],
    [
      "badges",
      "Status badges",
      "Pair a short label with a colored indicator to show a publishing state.",
    ],
    [
      "input",
      "Text field",
      "Enter an email address to see inline feedback as you type.",
    ],
    [
      "segmented",
      "Segmented control",
      "Choose one layout from a group of related options.",
    ],
    [
      "switch",
      "Switch",
      "Turn live updates on or off with a switch that reports its state to assistive technology.",
    ],
    [
      "checkbox",
      "Checkbox",
      "Mark a review task complete using the label or the checkbox.",
    ],
    [
      "slider",
      "Slider",
      "Drag the thumb or use the arrow keys to set the volume.",
    ],
    [
      "rating",
      "Star rating",
      "Pick a score from one to five. Each star is a button with an accessible label.",
    ],
    [
      "select",
      "Select",
      "Choose a project role with the browser’s native option picker.",
    ],
    [
      "stepper",
      "Stepper",
      "Adjust a quantity between zero and ten. Each button stops at its limit.",
    ],
    [
      "progress",
      "Progress ring",
      "Show completion as a percentage using an SVG ring and a readable value.",
    ],
  ],
  blocks: [
    [
      "tasks",
      "Task list",
      "Check off a task to update the count and progress ring together.",
    ],
    [
      "activity",
      "Activity chart",
      "Compare seven and thirty days of sample traffic. The totals and line change with the period.",
    ],
    [
      "team",
      "Team access",
      "Change a teammate’s role. Each row handles its own selection by member ID.",
    ],
    [
      "preferences",
      "Notification settings",
      "Mute sounds and turn them back on. The slider remembers its previous value.",
    ],
    [
      "feedback",
      "Feedback form",
      "Select a rating, leave a comment and edit your response. This example keeps the response in memory.",
    ],
  ],
  templates: [
    [
      "dashboard",
      "Project dashboard",
      "Explore the team, compare page views and finish the release checklist on a single screen.",
    ],
    [
      "settings",
      "Workspace settings",
      "Switch between members, notifications and feedback. Each panel keeps its state when you leave.",
    ],
  ],
};

export const catalog = sections.flatMap((section) =>
  entries[section.id].map(([slug, title, description]) => {
    const dir = section.id;
    const path = (section.path === "/" ? "" : section.path) + "/" + slug;
    const demo = modules["./" + dir + "/" + slug + ".ts"];
    if (!demo) throw Error("Missing UI kit example " + slug);
    return { section: dir, slug, title, description, path, demo };
  }),
);
export type Entry = (typeof catalog)[number];

export function route(path: string) {
  const clean = path.replace(/\/+$/, "") || "/";
  const current = catalog.find((e) => e.path === clean);
  const section = sections.find((s) =>
    current ? s.id === current.section : s.path === clean,
  );
  return { section, current };
}
