import type { Now } from "../parts.ts";
import { belt } from "./belt.ts";
import { forms } from "./forms.ts";
import { map } from "./map.ts";
import { tree } from "./tree.ts";
import { wires } from "./wires.ts";

export interface View {
  id: string;
  title: string;
  /** What this diagram shows better than the others. */
  about: string;
  draw(n: Now): string;
}

export const VIEWS: View[] = [
  {
    id: "belt",
    title: "Conveyor",
    about: "Follow one piece from the text to a patch",
    draw: belt,
  },
  {
    id: "tree",
    title: "Tree",
    about: "See the nodes grow, the reads climb, the update walk down",
    draw: tree,
  },
  {
    id: "wires",
    title: "Wires",
    about: "See which state field can change which place",
    draw: wires,
  },
  {
    id: "forms",
    title: "Forms",
    about: "See the data format and the code patterns with their blanks",
    draw: forms,
  },
  {
    id: "map",
    title: "Map",
    about: "See all lines and all stages at once",
    draw: map,
  },
];
