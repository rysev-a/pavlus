import { readFileSync } from "node:fs";

// The overview, compiler and browser tests share these exact source files.
const example = (file: string) =>
  readFileSync(
    new URL(`../examples/reference/${file}`, import.meta.url),
    "utf8",
  ).trimEnd();
export const counterTemplate = example("counter.pavlus");
export const counterApp = example("counter.ts");
export const usersTemplate = example("users.pavlus");
export const usersApp = example("users.ts");

export const bootState = {
  loading: false,
  ready: false,
  users: [] as unknown[],
  error: "",
};
export const loadingState = {
  loading: true,
  ready: false,
  users: [] as unknown[],
  error: "",
};
export const readyState = {
  loading: false,
  ready: true,
  users: [
    { id: 1, name: "Ann" },
    { id: 2, name: "Bob" },
    { id: 3, name: "Clara" },
  ],
  error: "",
};
export const afterRemoveState = {
  ...readyState,
  users: readyState.users.filter((u) => u.id !== 3),
};
