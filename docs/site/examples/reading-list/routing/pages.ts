import { type Route, viewOf } from "@pavlus/client";
import content from "./content.pavlus";

const books = new Map([
  [
    "garden",
    {
      title: "The Secret Garden",
      description: "Mary explores a hidden garden in Yorkshire.",
      place: "Yorkshire",
      theme: "Friendship",
    },
  ],
  [
    "time",
    {
      title: "The Time Machine",
      description: "A traveller visits the distant future.",
      place: "London",
      theme: "Time travel",
    },
  ],
]);

function describe(route: Route) {
  const id = route.params.id;
  return (
    books.get(id) ?? {
      title: `Book ${id}`,
      description: "This ID matches the pattern but has no catalog entry.",
    }
  );
}

export const overview = viewOf(content, {
  select: ({ route }: { route: Route }) => describe(route),
})!;

export const notes = viewOf(content, {
  select({ route }: { route: Route }) {
    const book = describe(route);
    if (!("place" in book)) return book;
    const newest = new URLSearchParams(route.search).get("sort") === "newest";
    const rows = [
      { id: "setting", text: `Setting · ${book.place}` },
      { id: "theme", text: `Theme · ${book.theme}` },
    ];
    if (newest) rows.reverse();
    return {
      title: book.title,
      order: newest ? "Newest first" : "Oldest first",
      notes: rows.map((row) => ({
        ...row,
        selected: route.hash === "#" + row.id,
      })),
    };
  },
})!;
