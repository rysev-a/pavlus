import { type CreateAppOptions, createApp } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { createHttpPlugin } from "@pavlus/client/plugins/http";
import { createStorePlugin } from "@pavlus/client/plugins/store";
import { type Book, book } from "./book.ts";
import { catalog } from "./catalog.ts";
import { shelf } from "./shelf.ts";

const garden: Book = {
  title: "The Secret Garden",
  author: "Frances Hodgson Burnett",
  read: false,
};

type Observer = CreateAppOptions<Book>["onStep"];

export function openBook(mount: Element, onStep?: Observer) {
  return createApp({
    mount,
    app: book,
    plugins: { dom: new DomPlugin(), store: createStorePlugin(garden) },
    onStep,
  });
}

export function openShelf(
  mount: Element,
  withCatalog: boolean,
  onStep?: Observer,
  fetcher = fetch,
) {
  const books = {
    garden,
    time: { title: "The Time Machine", author: "H. G. Wells", read: false },
  };
  const loadLabel = withCatalog ? "Load another book" : "";
  return createApp({
    mount,
    app: withCatalog ? catalog : shelf,
    plugins: {
      dom: new DomPlugin(),
      store: createStorePlugin({ books, loadLabel }),
      ...(withCatalog && { http: createHttpPlugin({ fetch: fetcher }) }),
    },
    onStep,
  });
}
