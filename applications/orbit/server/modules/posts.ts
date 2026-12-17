import type { Message } from "@pavlus/core";
import { sql } from "@pavlus/server";
import {
  change,
  type Input,
  Invalid,
  imageOf,
  line,
  numberOf,
  type State,
} from "../domain.ts";

export default function posts(m: Message, s: State) {
  const { key, values } = m.payload as Input;
  const me = s.viewer,
    local = s.local;
  const club = s.page.area === "groups" ? s.page.id : 0;
  switch (m.id) {
    case "more":
      return change({ local: { limit: Math.min(96, local.limit + 8) } });
    case "picker":
      return change({ local: { picker: !local.picker } });
    case "attach": {
      const name = values.ref;
      if (!/^file-[a-f0-9]{32}$/.test(name))
        throw new Invalid("Unknown image.");
      return change(
        {
          local: { photo: name, picker: false },
          notice: "Photo added",
          privateTo: [me],
        },
        sql`select name from uploads where name=${name} and owner_id=${me}`,
      );
    }
    case "choose":
      return change({ local: { photo: picture(key), picker: false } });
    case "unpick":
      return change({ local: { photo: "" } });
    case "view":
      return change({ local: { light: picture(key) } });
    case "dismiss":
      return change({ local: { light: "" } });
    case "publish": {
      const body = values.body?.trim() || "";
      if (!body && !local.photo)
        throw new Invalid("Write a post or pick a photo.");
      if (body) line(body);
      return change(
        {
          notice: "Post published",
          reset: true,
          local: { photo: "", picker: false },
        },
        sql`insert into posts(author,body,photo,club)
     select ${me},${body},${local.photo || null},${club || null}::int
     where ${!club} or exists(select from members where who=${me} and club=${club})`,
      );
    }
    case "comment": {
      const open = local.expanded || (s.page.area === "post" ? s.page.id : 0);
      return change({ local: { expanded: open === key ? -1 : numberOf(key) } });
    }
    case "reply":
      return change(
        { reset: true, local: { expanded: numberOf(key) } },
        sql`insert into replies(author,post,body) values(${me},${numberOf(key)},${line(values.body, 600)})`,
      );
    case "save":
    case "like": {
      const post = numberOf(key),
        kind = m.id;
      return change(
        { privateTo: kind === "save" ? [me] : undefined },
        sql`
    with removed as (delete from reactions where who=${me} and post=${post} and kind=${kind} returning post),
    added as (insert into reactions(who,post,kind) select ${me},${post},${kind}
    where not exists(select from removed) on conflict do nothing returning post)
    select post from removed union all select post from added`,
      );
    }
    case "share":
      return change(
        { notice: "Shared to your profile" },
        sql`insert into posts(author,body,photo,original)
    select ${me},body,photo,id from posts where id=${numberOf(key)}`,
      );
    case "edit":
      return change({ local: { editor: numberOf(key), removing: 0 } });
    case "cancel":
      return change({ local: { editor: 0, removing: 0 } });
    case "update":
      return change(
        { local: { editor: 0 }, notice: "Post updated" },
        sql`update posts set body=${line(values.body)} where author=${me} and id=${numberOf(key)}`,
      );
    case "remove":
      return change({ local: { removing: numberOf(key), editor: 0 } });
    case "confirm":
      if (local.removing === numberOf(key))
        return change(
          { local: { removing: 0 }, notice: "Post deleted" },
          sql`delete from posts where author=${me} and id=${key}`,
        );
      return [];
    default:
      return [];
  }
}
function picture(key: unknown) {
  return typeof key === "string" && /^file-[a-f0-9]{32}$/.test(key)
    ? key
    : imageOf(key);
}
