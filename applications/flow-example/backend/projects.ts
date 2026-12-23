import type { Message } from "@pavlus/client";
import { httpEffector as http, pgEffector as pg } from "@pavlus/server";

export function handle(msg: Message) {
  switch (msg.id) {
    case "projects.list":
      return [
        pg.query(
          `select id, name, updated_at
           from projects
           order by updated_at desc, id desc`,
          { replyTo: "projects.listed", onError: "projects.failed" },
          [],
        ),
      ];
    case "projects.listed": {
      const { rows } = msg.payload as { rows: unknown[] };
      return [http.json({ projects: rows }, 200)];
    }
    case "projects.failed":
      return [http.json({ error: "Could not load projects" }, 503)];
  }
}
