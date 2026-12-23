import type { Labels } from "../labels.ts";
import { type Message, namespace } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./settings.pavlus";
import "./settings.css";
import team from "../blocks/team.ts";
import preferences from "../blocks/preferences.ts";
import feedback from "../blocks/feedback.ts";
const tabs = [0, 1, 2];
function page(selected: number) {
  return {
    teamOpen: selected === tabs[0],
    preferencesOpen: selected === tabs[1],
    tabs: tabs.map((id) => ({ id, active: String(id === selected) })),
  };
}
const initial = {
  ...page(tabs[0]),
  team: team.initial,
  preferences: preferences.initial,
  feedback: feedback.initial,
};
const children = [
  namespace("team", team, { key: "team" }),
  namespace("preferences", preferences, { key: "preferences" }),
  namespace("feedback", feedback, { key: "feedback" }),
];
function dispatch(message: Message, state: typeof initial) {
  if (message.id === "select")
    return [store.merge(page(Number(message.payload)))];
  return children.flatMap((child) => child(message, state));
}

function present(state: typeof initial, labels: Labels) {
  const text = labels.settings;
  return {
    ...state,
    text,
    tabs: state.tabs.map((tab) => ({ ...tab, name: text.tabs[tab.id] })),
    team: team.present(state.team, labels),
    preferences: preferences.present(state.preferences, labels),
    feedback: feedback.present(state.feedback, labels),
  };
}
export default { view, initial, dispatch, present };
