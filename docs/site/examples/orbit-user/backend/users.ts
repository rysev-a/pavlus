import type { Message } from "@pavlus/core";
import { pgEffector as pg, sql, wsEffector as ws } from "@pavlus/server";

const list = () =>
  pg.query("SELECT id, name, city FROM users ORDER BY id DESC LIMIT 20", {
    replyTo: "users.listed",
    onError: "users.failed",
  });

const field = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

export function users(
  message: Message,
  render: (rows: object[], request: string) => string,
) {
  const ack = message.ctx?.ack;
  switch (message.id) {
    case "ws.message": {
      let packet;
      try {
        packet = JSON.parse((message.payload as { data: string }).data);
      } catch {
        return [];
      }
      if (packet?.id === "join") return [list()];
      if (packet?.id !== "event" || packet.event !== "createUser") return [];

      const name = field(packet.values?.name);
      const city = field(packet.values?.city);
      if (!name || !city || name.length > 60 || city.length > 60) {
        return [
          ws.send({
            ack: packet.seq,
            blocks: [],
            notice: "Enter a name and a city (1–60 characters).",
          }),
        ];
      }
      const insert = pg.query(
        sql`INSERT INTO users (name, city) VALUES (${name}, ${city})`,
        { replyTo: "users.created", onError: "users.failed" },
      );
      // Keep the form sequence on this request, outside the database.
      return [{ ...insert, ctx: { ...message.ctx, ack: packet.seq } }];
    }
    case "users.created":
      return [list()];
    case "users.listed": {
      const { rows } = message.payload as { rows: object[] };
      const blocks = [
        {
          slot: "users",
          html: render(rows, ack ? String(message.ctx?.rid) : ""),
        },
      ];
      if (!ack) return [ws.send({ ready: true, blocks })];
      const frame = { blocks, plugins: ["workshop"] };
      return [
        ws.send({ ...frame, ack, reset: true, notice: "User created" }),
        ws.broadcast(undefined, frame, String(message.ctx?.connId)),
      ];
    }
    case "users.failed":
      return [
        ws.send({
          ack,
          ready: true,
          blocks: [],
          notice: "Database error. Check the backend console.",
        }),
      ];
    default:
      return [];
  }
}
