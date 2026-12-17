import { type Message, viewOf } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import template from "./book.pavlus";

export type Book = {
  title: string;
  author: string;
  read: boolean;
};

export function display(book: Book) {
  return { ...book, action: book.read ? "Mark unread" : "Mark read" };
}

const view = viewOf(template, { select: display })!;

export function handleBook(message: Message, state: Book) {
  switch (message.id) {
    case "toggle":
      return [store.set("read", !state.read, { onSuccess: "paint" })];

    case "paint": {
      const { prev, next } = message.payload as { prev: Book; next: Book };
      return [DomPlugin.update(view.diff(prev, next))];
    }

    default:
      return [];
  }
}

export const book = { view, dispatch: handleBook };
