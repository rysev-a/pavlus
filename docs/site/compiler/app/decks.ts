import type { Deck } from "./deck.ts";
import { ID_DECK, ID_LIVE } from "./id-slides.ts";
import { IF_DECK, IF_LIVE } from "./if-slides.ts";
import { LINES } from "./lines-slides.ts";
import type { Exhibit } from "./memory.ts";
import { DUEL, PLACE_DECK, PLACE_IF_LIVE, PLACE_LIVE } from "./place-slides.ts";
import { HELLO } from "./slides.ts";

/** The presentations, from simple to hard. */
export const DECKS: Deck[] = [HELLO, LINES, ID_DECK, IF_DECK, PLACE_DECK];

/** The live slides that show what is behind their page. */
export const EXHIBITS: Record<string, Exhibit> = {
  id: ID_LIVE,
  if: IF_LIVE,
  place: PLACE_LIVE,
  "place-if": PLACE_IF_LIVE,
  duel: DUEL,
};
