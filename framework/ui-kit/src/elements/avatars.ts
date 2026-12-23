import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./avatars.pavlus";
import "./avatars.css";

const initial = {
  expanded: false,
  open: "false",
  more: "+2",
  people: [
    {
      name: "Mira Chen",
      back: "#ffdbac",
      skin: "#ffbe90",
      hair: "#282837",
      shirt: "#e6634d",
      hairBack: "M11 40C6 12 17 7 28 7S50 11 45 40L38 44H18Z",
      fringe: "M13 25Q9 9 28 8Q46 9 43 27L34 16Q29 23 13 25Z",
      glasses: false,
    },
    {
      name: "Noah Cole",
      back: "#c7e5ff",
      skin: "#ad6648",
      hair: "#352839",
      shirt: "#405ce6",
      hairBack: "M15 27Q5 12 15 11Q16 3 25 6Q30 1 36 7Q48 6 46 20L40 28Z",
      fringe: "M13 26V14L41 11V25L36 18L29 20L24 18L18 19L16 25Z",
      glasses: true,
    },
    {
      name: "Iris Wu",
      back: "#e0d6ff",
      skin: "#ffd2ad",
      hair: "#883e35",
      shirt: "#187f75",
      hairBack: "M11 45L12 25Q13 7 28 8Q44 8 44 26L49 45Z",
      fringe: "M12 25Q10 7 28 7Q46 8 43 26L35 20L28 14Q23 23 12 25Z",
      glasses: false,
    },
  ],
};
function dispatch({ id }: Message, state: typeof initial) {
  return id === "expand"
    ? [
        store.merge({
          expanded: !state.expanded,
          open: String(!state.expanded),
          more: state.expanded ? "+2" : "−",
        }),
      ]
    : [];
}

export default { view, initial, dispatch };
