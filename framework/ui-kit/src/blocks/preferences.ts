import type { Labels } from "../labels.ts";
import { type Message, namespace } from "@pavlus/client";
import view from "./preferences.pavlus";
import "./preferences.css";
import toggle from "../elements/switch.ts";
import slider from "../elements/slider.ts";
const initial = {
  mentions: toggle.initial,
  sounds: toggle.initial,
  volume: slider.initial,
};
const children = [
  namespace("mentions", toggle, { key: "mentions" }),
  namespace("sounds", toggle, { key: "sounds" }),
  namespace("volume", slider, {
    key: "volume",
    active: (s) => s.sounds.enabled,
  }),
];
function dispatch(message: Message, state: typeof initial) {
  return children.flatMap((child) => child(message, state));
}

function present(
  state: typeof initial,
  { preferences: text, slider: volumeText }: Labels,
) {
  return {
    ...state,
    text,
    volumeText,
    mentionsText: { label: text.mentions },
    soundsText: { label: text.sounds },
  };
}
export default { view, initial, dispatch, present };
