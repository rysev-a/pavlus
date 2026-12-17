// @vitest-environment jsdom
/// <reference types="vite/client" />
import { expect, test } from "vitest";
import readme from "../../README.md?raw";
import { mountView } from "../testing/mod.ts";
import { compileToView } from "./mod.ts";

const examples = Array.from(
  readme.matchAll(/^```pavlus\r?\n([\s\S]*?)^```/gm),
  (match) => match[1],
);

test("every complete Pavlus template in the client README compiles", () => {
  expect(examples.length).toBeGreaterThanOrEqual(2);
  for (const source of examples) compileToView(source);
});

test("the first template renders all branches and sends the current tab index", () => {
  const view = compileToView(examples[0]);
  const model = (tabs: { id: number; title: string }[], loading = false) => ({
    topMenuItems: [],
    tabs,
    loading,
    hasTabs: tabs.length > 0,
  });
  const dom = mountView(view, model([]));
  expect(dom.root.textContent).toContain("Nothing here");
  dom.set(model([], true));
  expect(dom.root.textContent).toContain("Loading...");
  const tabs = [
    { id: 5, title: "Home" },
    { id: 7, title: "Docs" },
  ];
  dom.set(model(tabs));
  const links = dom.root.querySelectorAll(".tab");
  expect(Array.from(links, (link) => link.textContent)).toEqual([
    "Home",
    "Docs",
  ]);
  const click = () =>
    links[1].dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  expect(click()).toBe(false);
  expect(dom.messages[0]).toMatchObject({ id: "switchTab", payload: 1 });
  dom.set(model([...tabs].reverse()));
  expect(dom.root.querySelector(".tab")).toBe(links[1]);
  expect(click()).toBe(false);
  expect(dom.messages[1]).toMatchObject({ id: "switchTab", payload: 0 });
  dom.unmount();
});
