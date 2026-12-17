import { compose, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { routeBook, type Shelf, shelfView } from "./shelf.ts";

const paint = { onSuccess: "paint" };

export function handleCatalog(message: Message, state: Shelf) {
  switch (message.id) {
    case "load":
      return [
        store.merge({ loading: true, loadLabel: "Loading…", error: "" }, paint),
        http.request({
          id: "catalog",
          url: "./books.json",
          onSuccess: "loaded",
          onError: "failed",
        }),
      ];

    case "loaded": {
      const { data } = message.payload as { data: Shelf["books"] };
      const books = { ...state.books, ...data };
      return [store.merge({ books, loading: false, loadLabel: "" }, paint)];
    }

    case "failed":
      return [
        store.merge(
          {
            loading: false,
            loadLabel: "Try again",
            error: "Couldn’t load books.",
          },
          paint,
        ),
      ];

    case "paint": {
      const { prev, next } = message.payload as { prev: Shelf; next: Shelf };
      return [DomPlugin.update(shelfView.diff(prev, next))];
    }

    default:
      return [];
  }
}

export const catalog = {
  view: shelfView,
  dispatch: compose<Shelf>(handleCatalog, routeBook),
};
