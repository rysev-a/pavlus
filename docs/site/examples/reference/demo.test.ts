// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("the overview counter repaints the existing score", async () => {
  const { counter } = await import("./counter.ts");
  try {
    const score = document.querySelector(".score")!;
    expect(score.textContent).toBe("Count: 0");
    document.querySelector("button")!.click();
    expect(score.isConnected).toBe(true);
    expect(score.textContent).toBe("Count: 1");
  } finally {
    counter.dispose();
  }
});

test("the overview user list paints loading, the response and one removal", async () => {
  const data = ["Ann", "Bob", "Clara"].map((name, i) => ({ id: i + 1, name }));
  let respond!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    respond = resolve;
  });
  vi.stubGlobal("fetch", () => pending);
  const { users } = await import("./users.ts");
  try {
    expect(document.querySelector(".muted")?.textContent).toBe("Loading…");
    respond(Response.json(data));
    const rows = () => [...document.querySelectorAll<HTMLElement>(".row")];
    await vi.waitFor(() => expect(rows()).toHaveLength(3));
    const [ann, bob, clara] = rows();
    expect(clara.textContent).toBe("Clara");
    clara.click();
    expect(rows()).toHaveLength(2);
    expect(ann.isConnected && bob.isConnected).toBe(true);
    expect(clara.isConnected).toBe(false);
  } finally {
    users.dispose();
  }
});

test("a failed users request clears loading and paints an error", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("offline");
  });
  const { users } = await import("./users.ts");
  try {
    await vi.waitFor(() =>
      expect(document.querySelector('[role="alert"]')?.textContent).toBe(
        "Could not load users.",
      ),
    );
    expect(document.querySelector(".muted")).toBeNull();
  } finally {
    users.dispose();
  }
});
