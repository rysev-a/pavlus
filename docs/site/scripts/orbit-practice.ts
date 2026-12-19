// Complete files for the feed exercise. check-orbit-guide.ts builds these
// same snippets in a disposable copy and drives them through two browsers.
export const feedFiles = {
  "server/models.ts": `import { sql } from "@pavlus/server";
import type { Query } from "./database.ts";
import type { State } from "./domain.ts";

export async function model(query: Query, s: State, _online: Set<number>) {
  const { area, id, url } = s.page;
  const home = area === "";
  const single = area === "post";
  const where = home ? sql\`true\`
    : single ? sql\`p.id = \${id}\` : sql\`false\`;
  const { rows } = await query(sql\`
    select p.id, p.author, a.name, p.body, p.photo
    from posts p join people a on a.id = p.author
    where \${where} order by p.id desc limit 8
  \`);
  const missing = !home && (!single || !rows.length);
  return {
    shell: { q: "", viewer: s.viewer },
    identity: "feed-" + url,
    view: missing ? "empty" : "feed",
    title: missing ? "Unavailable" : home ? "Recent posts" : "Post",
    data: { home, posts: rows },
    plugins: [] as string[],
  };
}`,
  "views/feed.pavlus": `if home
  h1 Recent posts
else
  h1 Post
for p in posts key p.id
  article.card.pad
    h3 {p.name}
    if p.body
      p {p.body}
    if p.photo
      img(src="/media/{p.photo}.jpg" width="160" alt="Post photo")
    a.link(href="/post/{p.id}") View post`,
  "views/top.pavlus": `div.bar
  a.brand(href="/") Orbit
  strong Viewer {viewer}`,
  "views/empty.pavlus": `h1 Page unavailable
a.link(href="/") Return to the feed`,
  "server/modules/posts.ts": `import type { Message } from "@pavlus/core";
import { sql } from "@pavlus/server";
import { change, line, type Input, type State } from "../domain.ts";

export default function posts(m: Message, s: State) {
  if (m.id !== "publish" || s.page.area !== "") return [];
  const { values } = m.payload as Input;
  const body = line(values.body);
  return change(
    { notice: "Post published", reset: true },
    sql\`insert into posts(author, body) values (\${s.viewer}, \${body})\`,
  );
}`,
};
export const composer = `  form.card.pad.stack(@submit.prevent=publish)
    label New post
      textarea(name="body" required maxlength="2000")
    button.btn(type="submit") Publish`;
