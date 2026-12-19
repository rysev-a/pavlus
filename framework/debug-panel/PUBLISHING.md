# Pavlus DevTools 2.2.0

## Build and verify

Use Node.js 24, npm and the supplied lockfile. In the source archive, start at the directory containing `package-lock.json`.

~~~sh
npm ci
npm run debug:build
~~~

Vite compiles [the panel](application) using the local client compiler, core and [panel controls](application/controls.css). [build.mjs](build.mjs) writes `extension/panel.js` and `panel.css`. [sync-firefox.mjs](sync-firefox.mjs) copies the shared files into `extension-firefox`. The manifests select a Chrome service worker or a Firefox background page. The icons are committed PNGs. The extension includes all executable code.

In a Git checkout, stage new files before packaging. Use `npx playwright install chromium` for tests and media generation. The optional `node framework/debug-panel/store-media.mjs` rebuilds the icons and promotional tile. Run `npm run debug:test` and `npm run debug:package` with the system zip and unzip tools. Verify with `cd output/devtools && shasum -a 256 -c SHA256SUMS`.

Upload the matching browser ZIP with `manifest.json` at its root. Attach the source ZIP separately for Mozilla review. Use [the 1280 × 800 screenshot](../../docs/site/devtools/preview.png) and the generated 440 × 280 tile. Keep public download links for the developer builds separate from the store listings.

## Listing copy

**Pavlus DevTools** helps developers follow messages through Pavlus components, inspect local state and trace asynchronous replies back to the effects that started them.

Open the Pavlus tab in browser developer tools on an application that includes the development agent. Select a message to see its route through the component tree. Compare the input and output at a child boundary, inspect plugin calls and follow **Why?** links across asynchronous work. Review state history, use undo and redo on the running app or export a recording to replay offline.

[Homepage and setup](https://alexeirysev.dev/pavlus/docs/devtools.html) · [Privacy](https://alexeirysev.dev/pavlus/docs/devtools.html#privacy) · [Support](https://github.com/rysev-a/pavlus/issues)

## Reviewer notes

The extension has one purpose, debugging Pavlus applications. Its content script uses `<all_urls>` to relay tagged page messages on development origins of the user's choice, including local hosts. The background script associates ports with tabs. The panel processes traces locally. Exports are user-initiated. The development agent can expose sensitive app state and supports store changes. Only enable it on a trusted development page.

To test a live session from the source archive, run `npx playwright install chromium` then `npm run debug:test`. The browser test serves the [fixture](tests/fixture.ts) on loopback. For a manual test, open [the installation check](https://alexeirysev.dev/pavlus/docs/devtools.html#check), open the Pavlus tab in developer tools, then choose Increment. Inspect counter.increment and undo the change in the panel. The online example is independent of the installed extension.
