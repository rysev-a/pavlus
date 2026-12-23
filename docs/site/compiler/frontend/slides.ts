import { type AppFn, viewOf } from "@pavlus/client";
import {
  createRouterPlugin,
  type Location,
  routerEffector as router,
} from "@pavlus/client/plugins/router";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { timeEffector as time } from "@pavlus/client/plugins/time";
import { DECKS } from "../app/decks.ts";
import { mountPage } from "../../shared/mount.ts";
import { slideStage } from "./slide-stage.ts";
import template from "./slides.pavlus";
import "./slides.css";

export type Slides = {
  deck: number;
  at: number;
  speed: number;
  playing: boolean;
};
const speeds = [0.5, 1, 2];
const first = (deck: number, chapter: number) =>
  DECKS[deck].beats.findIndex((b) => b.chapter === chapter);
const size = (deck: number, chapter: number) =>
  DECKS[deck].beats.filter((b) => b.chapter === chapter).length;
const last = (deck: number) => DECKS[deck].beats.length - 1;

export function readSlide(hash: string) {
  const parts = hash.slice(1).split("-");
  const index = DECKS.findIndex((d) => d.id !== "" && d.id === parts[0]);
  if (index >= 0) parts.shift();
  const deck = Math.max(0, index);
  const chapter = Math.max(
    0,
    DECKS[deck].chapters.findIndex((c) => c.toLowerCase() === parts[0]),
  );
  const number = Math.trunc(Number(parts[1])) || 1;
  const at =
    first(deck, chapter) +
    Math.min(Math.max(1, number), size(deck, chapter)) -
    1;
  return { deck, at };
}

export function slideHash({ deck, at }: Slides) {
  const d = DECKS[deck];
  const chapter = d.beats[at].chapter;
  return (
    "#" +
    [d.id, d.chapters[chapter].toLowerCase(), at - first(deck, chapter) + 1]
      .filter(Boolean)
      .join("-")
  );
}

function display({ deck, at, speed, playing }: Slides) {
  const current = DECKS[deck];
  const beat = current.beats[at];
  return {
    title: beat.title,
    first: !at && !deck,
    playing,
    play: playing ? "Pause" : "Play all slides",
    next:
      at === 0
        ? "Start"
        : at < last(deck)
          ? "Next"
          : deck < DECKS.length - 1
            ? `Example ${deck + 2}`
            : "Again",
    speed: speed === 0.5 ? "½×" : speed + "×",
    speedLabel: "Speed " + speed,
    decks: DECKS.map((d, index) => ({
      index,
      title: d.title,
      number: index + 1,
      label: `Example ${index + 1}: ${d.title}`,
      current: deck === index ? "page" : null,
    })),
    chapters: current.chapters.map((name, index) => {
      const done = Math.min(
        Math.max(at - first(deck, index) + 1, 0) / size(deck, index),
        1,
      );
      return {
        index,
        name,
        current: index === beat.chapter ? "step" : null,
        style: "--done:" + done,
      };
    }),
  };
}

const stop = time.cancel("beat");
export const handleSlide: AppFn<Slides> = ({ id, payload }, state) => {
  const { deck, at, playing, speed } = state;
  function show(target: number, position: number, play = false, chain = false) {
    const beat = DECKS[target].beats[position];
    const more = position < last(target);
    const next = { deck: target, at: position, playing: more && play, speed };
    // Some beats advance on their own even in manual mode.
    const words = beat.text.replace(/<[^>]+>/g, "").length + beat.title.length;
    const ms = chain && beat.then ? beat.then : play ? 2600 + words * 42 : 0;
    return [
      store.set(next),
      router.navigate(slideHash(next), { replace: true }),
      more && ms ? time.setTimeout("beat", ms / speed, "forward") : stop,
    ];
  }
  switch (id) {
    case "mounted":
      return [router.listen("route")];
    case "route": {
      const hash = (payload as Location).hash;
      if (hash === slideHash(state)) return [];
      const to = readSlide(hash);
      return show(to.deck, to.at);
    }
    case "chapter":
      return show(deck, first(deck, Number(payload)));
    case "deck":
      return show(Number(payload), 0);
    case "start":
      return show(deck, 0);
    case "end":
      return show(deck, last(deck));
    case "play":
      return playing
        ? [store.merge({ playing: false }), stop]
        : show(deck, at === last(deck) ? 0 : at + 1, true, true);
    case "speed":
      return [
        store.merge({
          speed: speeds[(speeds.indexOf(speed) + 1) % speeds.length],
        }),
      ];
    case "back":
      return at
        ? show(deck, at - 1)
        : deck
          ? show(deck - 1, last(deck - 1))
          : [stop, store.merge({ playing: false })];
    case "next":
      if (at === last(deck))
        return show(deck === DECKS.length - 1 ? deck : deck + 1, 0);
      return show(deck, at + 1, playing, true);
    case "forward":
      return at < last(deck) ? show(deck, at + 1, playing, true) : [];
    case "example":
      return [{ plugin: "scene", type: "example", payload }];
    default:
      return [];
  }
};

mountPage<Slides>(
  { ...readSlide(location.hash), speed: 1, playing: false },
  viewOf(template, { select: display })!,
  handleSlide,
  ["scene", slideStage()],
  { router: createRouterPlugin() },
);
