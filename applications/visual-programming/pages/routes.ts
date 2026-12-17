// The addresses of the app. There is one page — the plot — and every exercise
// of the Learn menu lives at its own address under it: the section, then the
// title ("/sorting/bubble-sort"). These helpers read an exercise into its
// address and back, so a click in the menu, a reload and a link from a friend
// all land on the same page.

import { slugOf } from "../core/slug.ts";
import {
  EX_SECTIONS,
  EXERCISES,
  sectionOf,
} from "../modules/plot/exercises.ts";

/** An address segment: lower-cased, with %xx escapes read back (a bad escape
    reads as it was written). */
const segOf = (seg: string): string => {
  try {
    return decodeURIComponent(seg).toLowerCase();
  } catch {
    return seg.toLowerCase();
  }
};

/** The address of an exercise: its section, then its title — the bubble sort
    of the sorting section lives at "/sorting/bubble-sort". */
export const exPathOf = (id: string): string => {
  const ex = EXERCISES.find((x) => x.id === id);
  return ex ? `/${slugOf(sectionOf(id))}/${slugOf(ex.title)}` : "/";
};

/** The exercise an address names, if it is one: the section first, the title
    second. An exact title wins; else the first one whose title starts with
    what is written ("/sorting/bubble" finds the bubble sort). */
export const exOfPath = (path: string): string | undefined => {
  const segs = path
    .split("/")
    .filter((s) => s.length > 0)
    .map(segOf);
  if (segs.length !== 2) return undefined;
  const where = segs[0]!;
  const what = segs[1]!;
  const sec = EX_SECTIONS.find((s) => slugOf(s.name) === where);
  if (!sec) return undefined;
  const rows = EXERCISES.filter((x) => sectionOf(x.id) === sec.name);
  const hit = rows.find((x) => slugOf(x.title) === what);
  if (hit) return hit.id;
  return rows.find((x) => slugOf(x.title).startsWith(what))?.id;
};
