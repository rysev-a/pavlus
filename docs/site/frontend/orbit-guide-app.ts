import {
  routerEffector as router,
  type Location,
} from "@pavlus/client/plugins/router";
import type { AppFn } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import type { Book } from "../scripts/orbit-book.ts";
import { sourceTokens, listing } from "../scripts/highlight.ts";

export function initial(book: Book) {
  return {
    book,
    current: 0,
    filter: "",
    open: false,
    done: [] as string[],
    selected: 0,
    copied: -1,
    fullFiles: [] as number[],
    failed: false,
  };
}
export type State = ReturnType<typeof initial>;

const number = (n: number) => String(n).padStart(2, "0");
function codeLines({
  file,
  code,
  added,
}: {
  file: string;
  code: string;
  added?: number[];
}) {
  const lines = sourceTokens(file, code);
  return lines.map((line, i) => ({
    number: i + 1,
    cls: !added ? "" : added.includes(i + 1) ? "added" : "existing",
    tokens: [
      ...line,
      ...(i < lines.length - 1 ? [{ t: "\n", c: "" }] : []),
    ].map(({ t, c }, index) => ({ text: t, cls: c ? "tk-" + c : "", index })),
  }));
}

export function select(s: State) {
  const chapter = s.book[s.current];
  const query = s.filter.toLowerCase().trim();
  const links = s.book.map((c, index) => ({
    id: c.id,
    part: c.part,
    title: c.title,
    url: "#" + c.id,
    complete: s.done.includes(c.id),
    current: index === s.current ? "page" : "false",
    matches:
      !query ||
      [
        c.title,
        c.part,
        c.lead,
        c.id,
        ...c.steps.flatMap((step) => [
          step.title,
          step.body,
          step.sample?.file,
        ]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
  }));
  const visible = links.filter((link) => link.matches);
  const example = chapter.examples[s.selected];
  const finished = s.done.includes(chapter.id);
  return {
    ...chapter,
    first: s.current === 0,
    total: s.book.length,
    count: s.done.length,
    totalSteps: s.book.reduce((n, c) => n + c.steps.length, 0),
    chapterNumber: number(s.current + 1),
    filter: s.filter,
    expanded: String(s.open),
    open: s.open,
    noMatches: !visible.length,
    finished,
    checked: String(finished),
    label: finished ? "✓ Completed" : "Mark complete",
    previous: links[s.current - 1],
    next: links[s.current + 1],
    links: visible.map((link, index) => ({
      ...link,
      group: visible[index - 1]?.part !== link.part,
    })),
    steps: chapter.steps.map((step, index) => ({
      ...step,
      index,
      number: number(index + 1),
      lines: step.sample ? codeLines(step.sample) : [],
      full: s.fullFiles.includes(index),
      ariaFull: String(s.fullFiles.includes(index)),
      copy: s.copied === index ? (s.failed ? "Select text" : "Copied") : "Copy",
    })),
    example: example && {
      input: listing("JSON", example.input),
      output: listing("JSON", example.output),
    },
    lab: chapter.id === "routing" ? "Explore the router" : "Inspect a handler",
    hint:
      chapter.id === "routing"
        ? "Choose an address to see the Page and default child returned by Orbit."
        : "Choose an action to see the effect returned for Mira. These examples run the real handler at build time and leave your database untouched.",
    examples: chapter.examples.map((e, index) => ({
      index,
      label: e.label,
      active: String(s.selected === index),
    })),
  };
}

export const handle: AppFn<State> = (m, s) => {
  switch (m.id) {
    case "restore": {
      const completed = m.payload;
      if (!Array.isArray(completed)) return [];
      return [
        store.merge({
          done: s.book.filter((c) => completed.includes(c.id)).map((c) => c.id),
        }),
      ];
    }
    case "mounted":
      return [router.listen("route")];
    case "route":
    case "visit": {
      const chapter =
        m.id === "route" ? (m.payload as Location).hash.slice(1) : m.payload;
      const current = Math.max(
        0,
        s.book.findIndex((c) => c.id === chapter),
      );
      return [
        store.merge({
          current,
          selected: 0,
          filter: "",
          open: false,
          fullFiles: [],
          copied: -1,
        }),
      ];
    }
    case "reselect":
      return m.payload === s.book[s.current].id
        ? [store.merge({ open: false, filter: "" })]
        : [];
    case "toggle":
      return [store.merge({ open: !s.open })];
    case "filter":
      return [store.merge({ filter: m.event?.value ?? "" })];
    case "choose":
      return [store.merge({ selected: Number(m.payload) })];
    case "complete": {
      const id = s.book[s.current].id;
      const done = s.done.includes(id)
        ? s.done.filter((c) => c !== id)
        : [...s.done, id];
      return [
        store.merge({ done }),
        { plugin: "reader", type: "persist", done },
      ];
    }
    case "expand": {
      const index = Number(m.payload);
      const fullFiles = s.fullFiles.includes(index)
        ? s.fullFiles.filter((i) => i !== index)
        : [...s.fullFiles, index];
      return [store.merge({ fullFiles })];
    }
    case "copy":
      return [
        {
          plugin: "reader",
          type: "copy",
          index: m.payload,
          chapter: s.current,
        },
      ];
    case "copied": {
      const { chapter, index, failed } = m.payload as {
        chapter: number;
        index: number;
        failed: boolean;
      };
      if (s.current !== chapter) return [];
      return [
        store.merge({ copied: index, failed }),
        time.setTimeout("clear", 1700, "copied"),
      ];
    }
    case "clear":
      return [store.merge({ copied: -1 })];
    default:
      return [];
  }
};
