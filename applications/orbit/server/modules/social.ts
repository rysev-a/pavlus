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
export default function social(m: Message, s: State) {
  const { key, values } = m.payload as Input,
    me = s.viewer;
  switch (m.id) {
    case "connect":
      return change(
        { notice: "Friend request sent" },
        sql`insert into friends(sender,recipient) values(${me},${numberOf(key)}) on conflict do nothing`,
      );
    case "accept":
      return change(
        { notice: "Friend added" },
        sql`update friends set accepted=true where sender=${numberOf(key)} and recipient=${me} and not accepted`,
      );
    case "disconnect":
      return change(
        { notice: "Connection removed" },
        sql`delete from friends where
   (sender=${me} and recipient=${numberOf(key)}) or (recipient=${me} and sender=${key})`,
      );
    case "join":
      return change(
        { notice: "Joined community" },
        sql`insert into members(who,club) values(${me},${numberOf(key)}) on conflict do nothing`,
      );
    case "leave":
      return change(
        { notice: "Left community" },
        sql`delete from members where who=${me} and club=${numberOf(key)}`,
      );
    case "rsvp":
      return change(
        { notice: "You’re going" },
        sql`insert into guests(who,outing) values(${me},${numberOf(key)}) on conflict do nothing`,
      );
    case "withdraw":
      return change(
        { notice: "RSVP canceled" },
        sql`delete from guests where who=${me} and outing=${numberOf(key)}`,
      );
    case "new":
      return change({ local: { create: !s.local.create } });
    case "group":
      return change(
        { local: { create: false }, notice: "Community created" },
        sql`with added as(
   insert into clubs(name,photo,about,owner_id) values(${line(values.name, 50)},${imageOf(values.photo)},${line(values.about, 240)},${me}) returning id)
   insert into members(club,who) select id,${me} from added`,
      );
    case "outing": {
      const when = values.date;
      if (
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when) ||
        !Number.isFinite(Date.parse(when + "Z"))
      )
        throw new Invalid("Choose a date and time.");
      return change(
        { local: { create: false }, notice: "Event created" },
        sql`with added as(
     insert into outings(title,place,starts,photo,host) values(${line(values.title, 70)},${line(values.place, 70)},${when + "Z"},${imageOf(values.photo)},${me}) returning id)
     insert into guests(outing,who) select id,${me} from added`,
      );
    }
    case "profile":
      return change(
        { url: "/u/" + me, notice: "Profile updated" },
        sql`update people set name=${line(values.name, 40)},city=${line(values.city, 50)},bio=${line(values.bio, 180)},cover=${imageOf(values.cover)} where id=${me}`,
      );
    case "read":
      return change(
        { notice: "Activity marked as read", privateTo: [me] },
        sql`insert into seen values(${me},now()) on conflict(who) do update set since=excluded.since`,
      );
    default:
      return [];
  }
}
