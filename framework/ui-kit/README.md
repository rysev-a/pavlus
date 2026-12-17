# Pavlus UI kit

[Browse the components](https://alexeirysev.dev/pavlus/ui-kit/) or try the [reading list guide](https://alexeirysev.dev/pavlus/docs/guide.html).

Search by name or category. Each preview uses the kit’s own controls and theme. Open a component, interact with the live examples, then switch to **Source** to see its template and handler. The Preview tab keeps its local state.

- **Components** includes 60 Pavlus examples based on [shadcn/ui](https://ui.shadcn.com/docs/components).
- **Blocks** combines controls into larger examples such as a cart or a board.
- **Templates** includes Flow Studio and Visual Builder from the diagram programming example.
- **Theming** sets the palette, typography, spacing and radius. The theme panel saves settings locally and exports CSS.
- **Template engine** lets you experiment with compiled Pavlus views.

## Run it

Use Node.js 24 and stable Rust from the repository root.

~~~sh
npm ci
rustup target add wasm32-unknown-unknown
npm run docs:dev
npm test -w @pavlus/ui-kit
npm run typecheck -w @pavlus/ui-kit
~~~

Open [the local kit](http://localhost:5198/ui-kit). For a production build, run `npm run docs:build` followed by `UI_KIT_BASE=/pavlus/ npm run build -w @pavlus/ui-kit`.

## How it is built

- **Style.** [styles.css](src/styles.css) defines the tokens and components. [kit.css](src/kit.css) lays out the gallery and demos. The [site navigation](../../docs/site/frontend/navigation.pavlus) is shared with the landing page.
- **Templates.** A page is `pages/<slug>/<slug>.pavlus`. A demo with state also
  has `pages/<slug>/<slug>.ts`: a `Component` whose handlers are pure
  (`select(msg) → [store.set("active", msg.payload)]`) and that exports its
  `initial` state. `pages.ts` finds both with `import.meta.glob`; the router
  does the rest (`routing` of the shell, one `+outlet`).
- **Adding a component** is adding that folder and a preview in `src/pages/home/home.pavlus` plus an entry in `src/registry.ts`
  (sidebar, home page, title and description). `tests/pages.test.ts` fails for
  an entry that has no page.
- **Adding a block or a template** is adding a folder with a `meta.ts` (title,
  group, description; a template also sets its `look`). Nothing else lists it.
  See [AUTHORING.md](./AUTHORING.md): the conventions, the rule that templates are
  built from blocks, and the traps of the template language.
- **Theming** is data: `theming.ts` holds the catalogs (fonts, palettes, sizes,
  styles, radii) and the pure functions that turn a look into CSS variables,
  with the contrast maths that keeps every palette readable; the `theme` plugin (`theme.ts`)
  is the only code that touches `<html>`, and the `random` plugin (`random.ts`) is
  where the random button gets its number, because application code cannot call
  `Math.random()`. A template's `look` is applied while its page is open.
  Font sizes and control heights are scaled where the stylesheets are loaded
  (`scaleSizes` in `vite.config.mjs`), so the admin-app stylesheet stays as it is.
- **Plugins.** `main.ts` is the only file with side effects: the store, DOM,
  router and time plugins from the framework, and a small `theme` plugin
  (`theme.ts`) that sets the `dark` / `light` class on `<html>`. The toasts of
  the Sonner page are dismissed by a timer of the time plugin.
- **Base path.** The landing page lives at `/` and the UI kit at `/ui-kit`.
  On GitHub Pages the kit lives at `/pavlus/ui-kit/`. The router
  plugin takes a `window` option, so `base-window.ts` shows it a window
  with the mount path removed and restores it on `pushState`. The app sees
  `/button` and links to `{root}/button`.
- **Source tab.** `source.ts` bundles every file of a page folder as a lazy raw
  chunk (`import.meta.glob(..., { query: "?raw" })`); a `source` plugin loads the
  one asked for and the pure `highlight` turns it into tokens. The pavlus
  highlighter is a few regular expressions, tested by re-joining the tokens of every
  file of the kit.
- **Direct links.** Pages has no history fallback, so the build also emits
  `404.html` as a copy of `ui-kit/index.html`. This lets the router handle
  direct visits to `/pavlus/ui-kit/button`. See `vite.config.mjs`.

## From a diagram to a running app

Flow Studio and the Visual Builder are two halves of one way to build an app: the
diagram is the data flow and the backend, the Visual Builder is the UI that is wired to
it. The demo is a CRM for a coffee shop, in both tools.

- **Run it in the browser.** Open the "Coffee shop CRM" demo of Flow Studio and press
  Run: the requests go through modules, a pipe, code and a plugin, against the tables of
  the design (`store.ts`, a small in-memory SQL). In the Visual Builder open the demo of
  the same name: it is linked to that diagram, which answers its requests.
- **Make the server.** `node scripts/flow-generate.ts coffee ../coffee-shop-app --name
  coffee-shop-app` writes a [@pavlus/server](../server) project: one file per module,
  the routes, the schema and the seed of the tables, the stubs of the plugins, tests.
  `coffee-shop-app/` is that output (a test keeps it in step with the design).
- **Run the server.** In `coffee-shop-app/`: `cp .env.example .env && npm run db:up &&
  npm start`. In the Visual Builder demo switch "Simulated backend" off: its requests go
  to `/crm-api`, which `npm run dev` proxies to the server on port 3020.
- **Check that they agree.** `src/tests/coffee-conformance.test.ts` runs one day
  of the shop through the simulation and through the real server and Postgres and
  compares every answer and every table (it is skipped without `COFFEE_API` and
  `DATABASE_URL`; the command is at its top).
- **Plugins.** `src/plugin-library/` is the library: the built-in plugins, made
  from `server/src/plugins` (`npm run gen:plugins`; a test fails when the server gets an
  effect the library does not know), and ready-made ones (mailer, stripe, s3, sms,
  queue) that a project can add. A plugin of a project can be kept in "My library" in
  the browser for the other projects.

## Deploy

`.github/workflows/ui-kit-pages.yml` type-checks, tests and builds the kit on
every pull request, and deploys `ui-kit/dist` to Pages on a push to `main`.
Once, in the repository: **Settings → Pages → Build and deployment → Source:
GitHub Actions**.

## Known limits

- The framework's DOM plugin creates `svg`/`math` elements in their namespace, so
  inline SVG works; the kit still draws icons as CSS masks over `currentColor`
  (`.k-icon-*`) and the charts as boxes (bars) and a clipped box (area) — a kit
  convention, kept for its zero-dependency look.
- Overlays (dialog, sheet, drawer, popovers) are state-driven markup and native
  `<details>`: no focus trap and no `Escape` to close.
