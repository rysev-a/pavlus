import type { Message } from "@pavlus/core";
import { sql } from "@pavlus/server";
import { change, type Input, numberOf, type State } from "../domain.ts";
import { tracks } from "../music.ts";

export default function music(m: Message, s: State) {
  const { key } = m.payload as Input;
  if (m.id === "stop") return change({ track: 0 });
  const id = numberOf(key);
  if (!tracks.some((track) => track.id === id)) return [];
  if (m.id === "play") return change({ track: id });
  if (m.id === "favorite")
    return change(
      { privateTo: [s.viewer] },
      sql`with removed as(delete from favorites where who=${s.viewer} and track=${id} returning track),
 added as (insert into favorites(who,track) select ${s.viewer},${id} where not exists(select from removed) on conflict do nothing returning track)
 select * from removed union all select * from added`,
    );
  return [];
}
