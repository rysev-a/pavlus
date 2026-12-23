import { expect, test } from "vitest";
import { handleBook } from "./book.ts";
import { routeBook } from "./shelf.ts";

const garden = {
  title: "The Secret Garden",
  author: "Frances Hodgson Burnett",
  read: false,
};

test("a click asks the store to change one field", () => {
  expect(handleBook({ id: "toggle" }, garden)).toEqual([
    {
      plugin: "store",
      type: "set",
      path: "read",
      value: true,
      onSuccess: "paint",
    },
  ]);
  expect(garden.read).toBe(false);
});

test("the parent adds the book key to the write and its reply", () => {
  const [effect] = routeBook(
    { id: "book.garden.toggle" },
    { books: { garden } },
  );
  expect(effect.path).toBe("books.garden.read");
  expect(effect.onSuccess).toBe("book.garden.paint");
});
