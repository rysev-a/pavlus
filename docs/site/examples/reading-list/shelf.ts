import { namespace, viewOf } from "@pavlus/client";
import { type Book, display, handleBook } from "./book.ts";
import template from "./shelf.pavlus";

export type Shelf = {
  books: Record<string, Book>;
  loadLabel?: string;
  loading?: boolean;
  error?: string;
};

function displayShelf(state: Shelf) {
  const rows = Object.entries(state.books).map(([id, book]) => ({
    id,
    ...display(book),
  }));
  return { ...state, rows };
}

export const shelfView = viewOf(template, { select: displayShelf })!;

export const routeBook = namespace<Shelf, Book>("book", handleBook, {
  each: "books",
  scope: template.meta!.embeds.book,
});

export const shelf = { view: shelfView, dispatch: routeBook };
