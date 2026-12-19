# Pavlus — working context

Live handoff notes for the agent threads working in this repo. Update on every
significant step; keep it terse. Full history is in git + the conversation.

## Ground rules

- Repo root `/Users/rysev-a/Projects/pavlus`; workspaces: `framework/*` and
  `applications/diagram-programming/` (+ `debug-panel/` — **owned by another thread,
  do NOT touch**; the Console tab for the debug panel is built there).
- Binaries live at the repo root: from a workspace dir they are
  `../../node_modules/.bin/{tsc,vitest}` (never `npx`).
- `npm run format` (root) is `biome format --write .`: it formats the whole
  repo whatever files you pass.
- After editing `.pavlus` templates, a stale vitest/vite cache can cause
  phantom e2e failures → `rm -rf node_modules/.vitest-cache node_modules/.vite*`
  at root and re-run.
- Template expressions are `Literal | Path` only — everything else is computed
  in component code (`framework/docs/philosophy.md`). Events are
  `@click=handler` or `@click=handler(path, "literal")`. Two holes with nothing
  static between them (`{a} {b}`) are a compiler warning: compose in code.
- Audit every template with the real compiler:
  `node /tmp/pavlus-audit.mts <dirs...>` (a throwaway script; recreate it from
  `compileTemplate` in `framework/client/src/compiler/mod.ts` if /tmp was
  cleared). As of 2026-11-10: 0 failures, 0 warnings outside `ui-kit/src/docs`.
- User language: Russian.

## Layout (2026-11)

- `framework/` — core, client (was frontend), server (was backend), ui-kit,
  debug-panel, editors, docs. The UI kit has 12 elements, 5 blocks and
  2 example pages. The docs are in `docs/site`.
- `applications/diagram-programming/` — the Pavlus client, `@pavlus/server`
  and Postgres (compose.yaml, :54340). Flow Studio, Visual Builder and the
  theme panel live in `editor/` within that workspace.
  Its shell keeps everything the bar reads in `state.bar` (`barOf` in
  `app/app.ts`); handlers that change a bar input write through `_write`.
- `docs/philosophy/` — the four philosophy docs (template engine, architecture,
  plugins, functional programming) + README; `framework/docs/philosophy.md` is
  the template contract they build on.
- The other applications (admin, coffee-shop, phone-crm, mobile-dev, team-up)
  were removed; their compose stacks are down and deleted.

## Open work (2026-11-10)

- `framework/editors/` (tree-sitter grammar, Zed highlights) still know arrows,
  ternaries and operators: slim them to `Literal | Path` + events.
- `docs/site/scripts/examples.ts` and `ast-view.ts`: check the examples against
  the slim language (`npm run docs:build`).

## Working on the UI kit

- `framework/ui-kit/src/catalog.ts` defines the entries and routes.
- `src/files.ts` includes each demo's imports in the source viewer and ZIP.
- Read `framework/ui-kit/AUTHORING.md` for the file conventions and tests.
- Run `npm run docs:dev` for the gallery and `npm run docs:test` for browser checks.
