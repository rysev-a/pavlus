import { sql } from "@pavlus/server";
import type { Query } from "./database.ts";
import { choices, media, photos, type State } from "./domain.ts";
import { tracks } from "./music.ts";

type Person = {
  id: number;
  name: string;
  avatar: string;
  bio: string;
  city: string;
  cover: string;
  accepted: boolean | null;
  sender: number;
  unread: number;
};
type Group = {
  id: number;
  name: string;
  photo: string;
  about: string;
  joined: boolean;
  size: number;
};
type Outing = {
  id: number;
  title: string;
  place: string;
  starts: Date;
  photo: string;
  attending: boolean;
  size: number;
};
type Post = {
  id: number;
  author: number;
  body: string;
  photo: string;
  club: number;
  created: Date;
  original: number;
  likes: number;
  liked: boolean;
  saved: boolean;
  comments: number;
  shares: number;
};
type Reply = {
  id: number;
  author: number;
  body: string;
  created: Date;
  post: number;
};
type Letter = {
  id: number;
  sender: number;
  recipient: number;
  body: string;
  created: Date;
};
type Activity = {
  kind: string;
  who: number;
  post: number;
  created: Date;
  fresh: boolean;
};

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
function ago(date: Date) {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  return minutes < 1
    ? "Just now"
    : minutes < 60
      ? minutes + " min ago"
      : minutes < 1440
        ? Math.floor(minutes / 60) + " hr ago"
        : shortDate.format(date);
}

export async function model(query: Query, s: State, online: Set<number>) {
  const { viewer: me, page, local } = s;
  const { area, id, tab, q } = page;
  const read = async <T>(stmt: ReturnType<typeof sql>) =>
    (await query(stmt)).rows as T[];
  const [people, clubs, outings, events] = await Promise.all([
    read<Person>(sql`select p.*,f.sender,f.accepted,(select count(*)::int from letters l
 where l.sender=p.id and recipient=${me} and not seen) unread from people p
 left join friends f on (sender=${me} and recipient=p.id) or (sender=p.id and recipient=${me}) order by p.id`),
    read<Group>(sql`select c.*,count(m.who)::int size,coalesce(bool_or(m.who=${me}),false) joined
 from clubs c left join members m on m.club=c.id group by c.id order by c.id`),
    read<Outing>(sql`select o.*,count(g.who)::int size,coalesce(bool_or(g.who=${me}),false) attending
 from outings o left join guests g on g.outing=o.id group by o.id order by o.starts`),
    read<Activity>(sql`select a.*, created>coalesce((select since from seen where who=${me}),'-infinity'::timestamptz) fresh from (
   select 'liked your post' kind,who,post,r.created from reactions r join posts p on r.post=p.id where p.author=${me} and kind='like'
   union all select 'commented on your post',r.author,r.post,r.created from replies r join posts p on p.id=r.post where p.author=${me}
   union all select 'sent a friend request',sender,null,created from friends where recipient=${me} and not accepted
   union all select 'shared your post',r.author,p.id,r.created from posts r join posts p on p.id=r.original where p.author=${me}
   ) a where who<>${me} order by created desc,who,post limit 60`),
  ]);
  const users = people.map((p) => ({
    ...p,
    src: media(p.avatar),
    banner: media(p.cover),
    url: "/u/" + p.id,
    chat: "/messages/" + p.id,
    online: online.has(p.id),
    self: p.id === me,
    incoming: p.accepted === false && p.sender !== me,
    pending: p.accepted === false && p.sender === me,
    first: p.name.split(" ")[0],
  }));
  const person = (n: number) => users.find((p) => p.id === n)!;
  const self = person(me);
  const groups = clubs.map((c) => ({
    ...c,
    src: media(c.photo),
    url: "/groups/" + c.id,
    total: c.size + (c.size === 1 ? " member" : " members"),
  }));
  const plans = outings.map((o) => ({
    ...o,
    src: media(o.photo),
    when: shortDate.format(o.starts) + " · " + clock.format(o.starts) + " UTC",
    day: o.starts.getUTCDate(),
    month: shortDate.format(o.starts).split(" ")[0],
  }));
  const contacts = users.filter((p) => p.accepted);
  const incoming = users.filter((p) => p.incoming);
  const unread = users.reduce((sum, p) => sum + p.unread, 0);
  const fresh = events.filter((e) => e.fresh).length;
  const nav = [
    ["", "home", "Feed"],
    ["messages", "chat", "Messages", unread],
    ["friends", "people", "Friends", incoming.length],
    ["groups", "group", "Communities"],
    ["photos", "image", "Photos"],
    ["music", "music", "Music"],
    ["events", "calendar", "Events"],
    ["saved", "bookmark", "Saved"],
  ].map(([slug, icon, label, count]) => ({
    url: "/" + slug,
    icon,
    label,
    count,
    active: slug === area,
  }));
  const current = tracks.find((t) => t.id === s.track);
  const track = current
    ? {
        ...current,
        audio: "/audio/" + current.id + ".wav",
        src: media(current.cover),
        next: (current.id % tracks.length) + 1,
      }
    : null;
  const shell = {
    self,
    unread,
    fresh,
    q,
    nav,
    track,
    contacts: contacts.slice(0, 6),
    mine: groups.filter((g) => g.joined).slice(0, 4),
    next: plans.find((o) => o.starts.getTime() > Date.now()),
    suggested: groups.filter((g) => !g.joined).slice(0, 3),
  };
  function show(
    view: string,
    title: string,
    data: object,
    identity = view,
    plugins: string[] = [],
  ) {
    return {
      view,
      title,
      identity,
      plugins: track ? [...plugins, "player"] : plugins,
      shell,
      data,
    };
  }
  const empty = () => show("empty", "Page unavailable", {});
  if (area === "missing") return empty();
  if (area === "music") {
    const saved = await read<{ track: number }>(
      sql`select track from favorites where who=${me}`,
    );
    const songs = tracks
      .map((t) => ({
        ...t,
        liked: saved.some((v) => v.track === t.id),
        src: media(t.cover),
        duration: "0:" + Math.round(1920 / t.tempo),
      }))
      .filter((t) => tab !== "mine" || t.liked);
    return show("music", "Music", {
      songs,
      empty: !songs.length,
      mine: tab === "mine",
      all: tab !== "mine",
    });
  }
  if (area === "settings")
    return show("settings", "Settings", {
      self,
      accounts: users.filter((p) => !p.self),
      covers: choices.map((c) => ({ ...c, current: c.name === self.cover })),
    });
  if (area === "activity")
    return show("activity", "Notifications", {
      fresh,
      items: events.map((e) => ({
        ...e,
        user: person(e.who),
        url: e.post ? "/post/" + e.post : "/friends?tab=requests",
        time: ago(e.created),
      })),
      empty: !events.length,
    });
  if (area === "friends") {
    const requests = tab === "requests",
      discover = tab === "discover";
    const list = requests
      ? incoming
      : discover
        ? users.filter((p) => !p.accepted && !p.self && !p.incoming)
        : contacts;
    return show("friends", "Friends", {
      list,
      empty: !list.length,
      requests,
      discover,
      all: !requests && !discover,
      count: incoming.length,
    });
  }
  if (area === "groups" && !id) {
    const list =
      tab === "mine"
        ? groups.filter((g) => g.joined)
        : groups.slice().reverse();
    return show("groups", "Communities", {
      list,
      mine: tab === "mine",
      all: tab !== "mine",
      empty: !list.length,
      choices,
      create: local.create,
    });
  }
  if (area === "events") {
    const list = tab === "mine" ? plans.filter((g) => g.attending) : plans;
    return show("events", "Events", {
      list,
      mine: tab === "mine",
      all: tab !== "mine",
      empty: !list.length,
      choices,
      create: local.create,
    });
  }
  if (area === "messages") {
    if (id && (id === me || !person(id))) return empty();
    const recent = await read<Letter>(
      sql`select distinct on (sender+recipient) * from letters where sender=${me} or recipient=${me} order by sender+recipient,id desc`,
    );
    const threads = recent
      .sort((a, b) => b.id - a.id)
      .map((l) => {
        const user = person(l.sender === me ? l.recipient : l.sender);
        return {
          id: user.id,
          user,
          active: user.id === id,
          preview: l.body,
          time: ago(l.created),
        };
      });
    const messages = id
      ? await read<Letter>(
          sql`select * from letters where least(sender,recipient)=least(${me}::int,${id}::int) and greatest(sender,recipient)=greatest(${me}::int,${id}::int) order by id desc limit 100`,
        )
      : [];
    return show(
      "inbox",
      "Messages",
      {
        threads,
        peer: person(id),
        empty: !threads.length,
        blank: !messages.length,
        choices: contacts,
        messages: messages.reverse().map((l) => ({
          ...l,
          own: l.sender === me,
          time: clock.format(l.created),
        })),
      },
      "chat-" + id,
      id ? ["thread"] : [],
    );
  }
  const uploads =
    area === "photos" || local.picker || local.light
      ? await read<{ name: string }>(
          sql`select name from uploads where owner_id=${me} order by created desc limit 60`,
        )
      : [];
  const items = [
    ...uploads.map(({ name }) => ({ name, src: media(name) })),
    ...choices,
  ];
  const index = items.findIndex((i) => i.name === local.light);
  const gallery = {
    items,
    light: local.light ? media(local.light) : "",
    nextPhoto: items[(index + 1) % items.length].name,
    prevPhoto: items.at(index < 0 ? -1 : index - 1)!.name,
  };
  const plugins = [
    ...(local.light ? ["gallery"] : []),
    ...(area === "photos" || local.picker ? ["upload"] : []),
  ];
  if (area === "photos")
    return show("photos", "Photos", gallery, "photos", plugins);
  const profile = area === "u" ? person(id) : undefined,
    group = area === "groups" ? groups.find((g) => g.id === id) : undefined;
  if ((area === "u" && !profile) || (area === "groups" && !group))
    return empty();
  const filters = [];
  const params = new URL(page.url, "http://local").searchParams;
  const before = Number(params.get("before"));
  if (Number.isSafeInteger(before) && before > 0 && before < 2147483648)
    filters.push(sql`p.id<${before}`);
  if (profile) filters.push(sql`p.author=${id}`);
  if (group) filters.push(sql`p.club=${id}`);
  if (area === "post") filters.push(sql`p.id=${id}`);
  if (area === "saved")
    filters.push(
      sql`exists(select from reactions where who=${me} and post=p.id and kind='save')`,
    );
  if (area === "search") filters.push(sql`strpos(lower(p.body),lower(${q}))>0`);
  if (!area && tab === "friends")
    filters.push(sql`p.author=any(${contacts.map((p) => p.id)}::int[])`);
  if (!area && tab === "groups")
    filters.push(
      sql`p.club=any(${groups.filter((g) => g.joined).map((g) => g.id)}::int[])`,
    );
  const records = await read<Post>(sql`select p.*,
   (select count(*)::int from reactions where post=p.id and kind='like') likes,
   exists(select from reactions where post=p.id and kind='like' and who=${me}) liked,
   exists(select from reactions where post=p.id and kind='save' and who=${me}) saved,
   (select count(*)::int from replies where post=p.id) comments,
   (select count(*)::int from posts x where x.original=p.id) shares
   from posts p where ${filters.length ? sql.join(filters, " and ") : sql`true`} order by p.id desc limit ${local.limit + 1}`);
  const expanded = local.expanded || (area === "post" ? id : 0);
  const replies =
    expanded > 0
      ? await read<Reply>(
          sql`select * from replies where post=${expanded} order by id desc limit 60`,
        )
      : [];
  const posts = records.slice(0, local.limit).map((p) => ({
    ...p,
    user: person(p.author),
    group: groups.find((g) => g.id === p.club),
    url: "/post/" + p.id,
    originalUrl: "/post/" + p.original,
    own: p.author === me,
    edit: p.id === local.editor,
    confirm: p.id === local.removing,
    open: p.id === expanded,
    src: p.photo ? media(p.photo) : "",
    time: ago(p.created),
    replies:
      p.id === expanded
        ? replies
            .slice()
            .reverse()
            .map((r) => ({
              ...r,
              user: person(r.author),
              time: ago(r.created),
            }))
        : [],
  }));
  const title =
    profile?.name ||
    group?.name ||
    (area === "search"
      ? "Search results"
      : area === "saved"
        ? "Saved"
        : area === "post"
          ? "Post"
          : "Feed");
  const match = (name: string) => name.toLowerCase().includes(q.toLowerCase());
  const found =
    area === "search" ? [...users, ...groups].filter((p) => match(p.name)) : [];
  if (posts.length) params.set("before", String(posts.at(-1)!.id));
  const older =
    records.length > local.limit && local.limit >= 96
      ? page.url.split("?")[0] + "?" + params.toString()
      : "";
  return show(
    "feed",
    title,
    {
      self,
      profile,
      group,
      home: !area,
      title,
      found,
      hasFound: !!found.length,
      search: area === "search",
      q,
      older,
      compose: !before && ((!area && !tab) || profile?.self || group?.joined),
      placeholder: "What’s on your mind, " + self.first + "?",
      all: !tab,
      friends: tab === "friends",
      groups: tab === "groups",
      posts,
      empty: !posts.length,
      more: records.length > local.limit && local.limit < 96,
      picker: local.picker,
      selection: local.photo ? media(local.photo) : "",
      ...gallery,
    },
    "feed-" + page.url,
    plugins,
  );
}
