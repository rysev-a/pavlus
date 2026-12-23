import type { Message } from "@pavlus/core";
import { sql } from "@pavlus/server";
import { change, type Input, line, numberOf, type State } from "../domain.ts";
export default function inbox(m: Message, s: State) {
  const me = s.viewer,
    peer = numberOf(s.page.id);
  if (m.id !== "send" || me === peer) return [];
  const body = line((m.payload as Input).values.body, 1500);
  return change(
    { privateTo: [me, peer], reset: true },
    sql`insert into letters(sender,recipient,body) values(${me},${peer},${body})`,
  );
}
