import type { Labels } from "../labels.ts";
import { namespace } from "@pavlus/client";
import view from "./team.pavlus";
import "./team.css";
import role from "../elements/select.ts";
const members = ["Mira Chen", "Noah Cole", "Iris Wu"].map((name, id) => ({
  id,
  name,
  initials: name
    .split(" ")
    .map((p) => p[0])
    .join(""),
  choices: role.initial.choices.map((c) => ({ ...c, active: c.id === id })),
}));
const initial = { members };
const dispatch = namespace("role", role, { each: "members" });

function present(state: typeof initial, labels: Labels) {
  const text = labels.team;
  const members = state.members.map((member) => ({
    ...member,
    ...role.present(member, labels),
    label: text.role + " " + member.name,
  }));
  return { text, members };
}
export default { view, initial, dispatch, present };
