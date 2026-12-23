import type { LiveObserver } from "@pavlus/client/live";
import type { SocketLike } from "@pavlus/client/plugins/ws";
import type { Effect, Message } from "@pavlus/core";
import type { StepTrace } from "@pavlus/devtools";

// Imported only by a development entry. Telemetry travels on the associated
// socket, before its application packet. Never serialize the actual message.
export function observeLive(): LiveObserver {
  let socket: WebSocket | undefined;
  let outgoing: number | undefined,
    direct = 0;
  const pending: string[] = [];
  const frames = new WeakMap<object, number>();
  const paints = new WeakMap<Effect, number>();
  function report(data: object) {
    const packet = JSON.stringify({ __pavlus: data });
    if (socket?.readyState === WebSocket.OPEN)
      WebSocket.prototype.send.call(socket, packet);
    else if (pending.length < 32) pending.push(packet);
  }
  function onStep(msg: Message, effects: Effect[], trace?: StepTrace) {
    if (!trace) return;
    const packet = msg.payload as
      { __pv?: number; values?: unknown; pop?: boolean } | undefined;
    if (msg.id === "send" || msg.id === "open") outgoing = trace.seq;
    if (msg.id === "receive" && packet) frames.set(packet, trace.seq);
    const input =
      msg.id === "send"
        ? packet?.pop
          ? "popstate"
          : packet?.values
            ? "submit"
            : "click"
        : trace.event?.type;
    report({
      seq: trace.seq,
      id: msg.id,
      input,
      parent: trace.cause?.seq ?? trace.event?.registeredBy?.seq,
      index: trace.cause?.index ?? trace.event?.registeredBy?.index,
      frame: msg.id === "receive" ? packet?.__pv : undefined,
      effects: effects.map((e) => [e.plugin, e.type]),
    });
  }
  return {
    onStep: Object.assign(onStep, {
      trace: true,
      direct(effect: Effect) {
        const seq = --direct;
        report({
          seq,
          id: "perform",
          parent: paints.get(effect),
          effects: [[effect.plugin, effect.type]],
        });
        return { seq, index: 0, plugin: effect.plugin };
      },
    }),
    socket: {
      create(url) {
        outgoing = undefined;
        const ws = (socket = new WebSocket(url));
        ws.addEventListener("open", () => {
          for (const packet of pending.splice(0))
            WebSocket.prototype.send.call(ws, packet);
        });
        ws.send = (text) => {
          const id = outgoing;
          outgoing = undefined;
          WebSocket.prototype.send.call(
            ws,
            id && typeof text === "string"
              ? JSON.stringify({ ...JSON.parse(text), __pv: id })
              : text,
          );
        };
        return ws as unknown as SocketLike;
      },
    },
    applied(frame, block) {
      const patches = "patches" in block ? block.patches : undefined;
      report({
        seq: --direct,
        id: "applyBlock",
        parent: frames.get(frame),
        effects: [["dom", patches ? "patch" : "replace"]],
        slot: block.slot,
        count: patches?.length ?? 1,
      });
    },
    paint(frame, effect) {
      const seq = frames.get(frame);
      if (seq) paints.set(effect, seq);
    },
  };
}
