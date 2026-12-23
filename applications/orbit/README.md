# Orbit

A local social network built on Pavlus, Node.js and PostgreSQL. Business
rules, page models, compiled templates and per-connection state live on
the server. The only browser entry point is [two lines](server/runtime.ts).
It boots the [Pavlus live runtime](../../framework/client/src/live/README.md).

[Build Orbit step by step](../../docs/site/orbit-guide.html) follows the app
through 26 chapters and 138 steps. Start with [routing](../../docs/site/orbit-guide.html#routing),
trace a [PostgreSQL write](../../docs/site/orbit-guide.html#publish), or
[rebuild the feed](../../docs/site/orbit-guide.html#starter) in a working copy.
The [notes exercise](../../docs/site/orbit-guide.html#notes) adds a private page,
a table, a handler and a regression test.

[Build Orbit with Pavlus](../../docs/site/orbit.html) is an interactive
walkthrough of the server setup, a public like and a private save.

## Trace two users in Pavlus DevTools

Run the following command at the repository root with Docker and Playwright Chromium available.

```sh
npm run test:debug -w orbit -- --demo
```

Open the **Private Pavlus DevTools** link printed by the command. In **Causality**, choose **Jump to action** and select `posts.like`. **Causes** shows Mira’s click and the WebSocket request. **What next?** follows the PostgreSQL write, the reads for each viewer and the DOM patches in both browsers. Compare `posts.save` for a private change and `posts.publish` for a form submission. **Isolate flow** highlights one path in place.

This demo keeps two isolated browser sessions and a temporary PostgreSQL database running. Open the printed Orbit URL to join them. Ctrl+C cleans up the demo. Omit `-- --demo` for an automated test.

For your own data, run `npm run debug -w orbit` instead. Use two browser profiles at `/` and `/demo/2` so they have separate cookies. This command uses the usual local Compose database. Keep the private link local. It can read activity across all sessions on that development server.

## Run locally

Use Node.js 24 and Docker with Compose. From the repository root run

```sh
npm install
npm run dev -w orbit
```

Open [Orbit](http://127.0.0.1:5201/). The server binds to loopback. Compose
runs PostgreSQL 17 on local port 54351 and persists data in its own volume.
Stop Node with Ctrl+C and stop the database with `npm run db:down -w orbit`.
Restart the command after changing a server file, template or browser plugin.

## Try two accounts

1. Open the [feed](http://127.0.0.1:5201/) as Alex. Type a draft.
2. Open [Mira’s demo session](http://127.0.0.1:5201/demo/2) in a private
   window or a different browser profile. Two tabs in one profile share
   the same account cookie. Settings offers all twelve demo accounts.
3. Like the lake photo as Mira. The number changes in Alex's feed while
   his draft stays in the same textarea.
4. Send a message from [Mira to Alex](http://127.0.0.1:5201/messages/1).
   Open [Alex’s conversation with Mira](http://127.0.0.1:5201/messages/2)
   in the original window. Enter sends a message and Shift+Enter inserts
   a line break.
5. Play a [track](http://127.0.0.1:5201/music), then visit another page.
   The player lives in its own region so navigation preserves playback.

## Features

| Area | Actions |
| --- | --- |
| Feed and profiles | Filter by friends or groups, edit your profile, create and delete posts, add photos, comment, like, save and share posts |
| People and communities | Send, accept, cancel and decline friend requests, join and create groups, publish to a group, search people, groups and posts |
| Conversations | Live one-to-one messages, online indicators, unread counts, the latest 100 messages per thread |
| Photos | Upload JPEG or PNG files up to 4 MiB, attach images to posts and use keyboard navigation or click to zoom |
| Music | Play five original short instrumentals synthesized in Node, skip tracks, save favorites and continue listening between pages |
| Events and notifications | Create an event in UTC, RSVP, view attendance, open activity links and mark notifications read |

The [fixture](server/schema.sql) creates 12 profiles, eight communities,
four events, conversations and 1,213 posts. Eight posts load at a time.
After 96 visible rows the next link advances a database cursor to keep the
DOM bounded. The photos are local copies from [Unsplash](https://unsplash.com/license).
[Source URLs](media.txt) are recorded for each asset. The accounts and
stories are fictional.

## Follow one click through the source

1. [The feed template](views/feed.pavlus) binds `@click=like(p.id)`. On
   first demand [the renderer](server/render.ts) compiles the trusted
   file using `compileToView`. It emits HTML, anchors and event bindings.
   The initial JSON application state and compiled views stay on the server.
2. [The server](server/server.ts) starts Pavlus HTTP and WebSocket plugins
   on one port. The browser sends the URL and HTML fingerprint to `/live`.
   A matching fingerprint returns zero replacement blocks. The generic
   runtime uses delegated event listeners on the existing elements.
3. A click sends `{"id":"event","event":"like","key":1213}`. The [live
   plugin](server/live.ts) checks the binding in the current view. The actor
   comes from the connection. A client cannot supply the writer's ID.
4. [The session](server/domain.ts) registers children with `attachChild` as
   their modules resolve. The [posts handler](server/modules/posts.ts)
   receives the local message and returns a data effect. The live plugin
   performs its parameterized SQL with the [PostgreSQL plugin](server/database.ts).
5. [Page models](server/models.ts) are read again for affected sessions.
   The compiler compares previous and current models. The WebSocket sends
   only changed regions or patch operations. For an insertion, the server
   serializes the inserted subtree to HTML. A route change can replace the
   main region while retaining navigation and audio.
6. The browser applies those operations with the [patch handler](../../framework/client/src/live/patch.ts).
   Extra capabilities arrive by name. A local list maps each name to
   `import()`, then `app.use(name, plugin)` starts the plugin once. No module
   source or arbitrary import URL travels in a WebSocket frame.

The server serializes work per connection, coalesces background refreshes
and limits pending requests. A disconnected idle session can resume for
30 seconds, up to 128 retained sessions. The revision, actor and URL must
match. A missing or stale revision triggers a full refresh. Pending writes
are never automatically retried.

## Verify the experiment

```sh
npm run typecheck -w orbit
npm test -w orbit
npx playwright install chromium
npm run test:browser -w orbit
```

The [browser test](tests/browser.ts) builds the production browser files
and runs two independent sessions against a temporary PostgreSQL container.
It checks server HTML with JavaScript disabled, DOM identity, drafts,
a forced disconnect, navigation history, database persistence, uploads,
plugin loading, music playback and social interactions. It leaves the
development database alone.

In a local run the first script was **9,821 bytes, 4,054 bytes gzipped**.
The initial feed HTML was about 5 KB gzipped. A like sent the second
browser **152 bytes of JSON**, excluding WebSocket framing. Timings and
payloads vary with content. The four optional plugins each compressed to
less than 600 bytes. Images, CSS, audio, browser networking overhead and
HTML are separate from the JavaScript measurement.

In the browser Network panel, filter by JS and reload the feed. Open the
attachment picker, photo viewer, conversation and player to see one more
script for each feature. Inspect the Messages tab for the `/live` socket
to follow clicks, form submissions and navigation.

## Scope

Orbit is a single-process development example. Anyone using the local
site can switch to any seeded account. Use sample data only. Media URLs
are accessible to anyone with the URL. Uploads have size, content type
and signature checks, and retain the original bytes and metadata.
A public service would need authentication, media processing and access
controls, moderation, rate limiting, distributed session management and
a strategy for targeting updates across processes. Broad public changes
currently trigger a model refresh for every connected browser. The demo
caps connections at 128 and has no production capacity claim.
