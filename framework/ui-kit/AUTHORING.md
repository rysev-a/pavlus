# Writing a Pavlus UI example

Start with the [button](src/elements/button.ts) for one control, the [task list](src/blocks/tasks.ts) for keyed children or the [dashboard](src/templates/dashboard.ts) for composition.

## Files

Choose `elements`, `blocks` or `templates` under [src](src). Use one unique slug across the catalog and give all three files that name.

- `.pavlus` defines the markup and events. Use native controls, label them and expose selected or pressed states to assistive technology.
- `.ts` imports the template and CSS and exports `{ view, initial, dispatch }` as the default. Keep the initial state immutable. Return effects from the handler.
- `.css` styles the example under its own `.pv-…` selector. Check narrow containers and keyboard focus. Only [base.css](src/base.css) is shared with the standalone examples.

## Composition

Import a child template directly from `"../elements/<slug>.pavlus"` or `"../blocks/<slug>.pavlus"`. Wire the child's events to its own state with `namespace` or handle them in the parent. Import the matching child module or its CSS so the block looks the same outside the gallery.

The gallery mounts each example under `demo.<slug>` and stores its state at `demos.<slug>`. [files.ts](src/files.ts) follows template imports, deduplicates the child files and supplies a standalone `main.ts`. Keep local imports inside the displayed file set. The [catalog tests](src/tests/catalog.test.ts) check that every relative import has a matching file.

## Translation

Add the titles and descriptions to [catalog.ts](src/catalog.ts) and [locale.ts](src/locale.ts). Put the preview labels under the same slug in [labels.ts](src/labels.ts) for English, Russian and Spanish.

The gallery passes the preview its current state and a `text` object. For derived labels or nested examples, export a `present(state, labels)` function on the example object. The [task list](src/blocks/tasks.ts) shows how to combine a translated phrase with a count. Keep identifiers stable across languages so selections survive a language change. The download includes only the label groups used by that example and its template imports.

## Registration and checks

Add the slug, title and short description to [catalog.ts](src/catalog.ts). The element URL is `/ui-kit/<slug>`. Blocks and templates include their section in the URL. Update the documented counts and browser checks when the selection changes.

Run `npm test -w @pavlus/ui-kit` and `npm run typecheck -w @pavlus/ui-kit`. Run `npm run docs:test` for the published site, including direct links, mobile navigation, preview interaction and source copying.
