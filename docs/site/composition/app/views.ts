import { viewOf } from "@pavlus/client";
import { compileToView } from "@pavlus/client/compiler";
import type { Card, State } from "./modules.ts";

export const cardTemplate = `article
  b {title}
  span {status}
  button(@click=save) Save
  button(@click=rename) Rename`;

export const boardTemplate = `import Card from "./card.pavlus"
section
  for card in cards key card.id
    +Card#card(key=card.id title=card.title status=card.status)`;

export const appTemplate = `import Board from "./board.pavlus"
main
  +Board#board(cards=cards)`;

export const cardView = compileToView<Card>(cardTemplate);
const boardView = compileToView(boardTemplate, {
  components: { Card: cardView },
});
const root = compileToView(appTemplate, { components: { Board: boardView } });

// The same key identifies both a rendered row and its state in the map.
export const appView = viewOf(root, {
  select: (state: State) => ({
    cards: Object.entries(state.board.items).map(([id, item]) => ({
      id,
      ...item,
    })),
  }),
})!;
export const boardScope = root.meta!.embeds.board;
export const cardScope = boardView.meta!.embeds.card;
