import type { Effect, Message } from "@pavlus/client";
import {
  routerEffector as router,
  type Location,
} from "@pavlus/client/plugins/router";

type Playback = {
  playing: boolean;
  finished: boolean;
  capture: boolean;
  position: number;
};
export function flowApp({ id, payload }: Message): Effect[] {
  const canvas = (type: string, value?: number) => [
    { plugin: "canvas", type, value },
  ];
  switch (id) {
    case "start":
      return [router.listen("route")];
    case "route":
      return ["#imports", "#map"].includes((payload as Location).hash)
        ? canvas("imports")
        : [];
    case "restart":
      return canvas("capture", 0);
    case "toggle": {
      const { playing, finished, capture, position } = payload as Playback;
      if (playing) return canvas("pause");
      if (finished || capture)
        return canvas("capture", finished ? 0 : position);
      return canvas("play");
    }
    case "pause":
      return canvas("pause");
    case "seek":
    case "step":
      return canvas(id, Number(payload));
    default:
      return [];
  }
}
