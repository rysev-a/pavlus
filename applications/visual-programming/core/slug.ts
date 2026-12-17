// The one little word trick the whole app shares: names as they read in the
// address. Pure string work — nothing here knows the app.

/** A name as it reads in the address: "Bubble sort" is "bubble-sort" — lower
    case, letters and digits only, one dash where other marks stood. */
export const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
