# Pavlus Studio

Draw a finite set of screens, decisions and effects. Each outgoing action has
a label and a destination. Studio compiles these transitions into a pure
Pavlus handler. The editor itself uses Pavlus.

## Run locally

From the repository root, install the workspace dependencies with `npm install`.
Use Node 24 and run `npm run dev -w @pavlus/studio`. Open
[Studio](http://localhost:5200/).

1. Select **Login page** and open **Actions** on its toolbar.
2. Choose **Add step → Custom node**. Click its name to enter Review order.
   Click the icon to choose a cart and **Add URL** to enter `/orders/review`.
3. Open **Messages**, add `order.approved` and select Login page as its destination.
4. On Login page, open **Actions** and add a Review action. Drag its link
   icon to Review order or choose the destination in the dropdown.
5. Choose **Code** to read the generated TypeScript or scenario JSON. Undo
   and redo include graph edits and node moves.

Click a connection label to edit it or drag it to reconnect. Press Enter to
save a text edit or Escape to cancel. The selected step's toolbar also lets
you change its icon, name and URL, edit connections and delete the step.

The scenario menu beside the logo lets you start a new graph, restore the
example, rename or import. Changes save locally in this browser. Export JSON
to keep multiple projects. In a new graph, add a page, select the starting
node and connect its Start action to your page. Add actions on that page to
reach other steps. A page with no actions ends the scenario.

## Move several steps

With **Select** active, drag a box from empty canvas space across the steps.
Shift-click to add or remove a step, or Shift-drag to extend the selection.
Drag any selected step to move them together. One Undo reverses the whole move.
Escape cancels a drag or clears the selection. Use **Pan** or the middle
mouse button to move the canvas.

## What gets compiled

The [example](src/auth.scenario.json) contains the nodes, coordinates, paths
and transitions. [Validation](src/graph.ts) checks missing destinations, duplicate
routes, unreachable steps, automatic loops, and paths to protected pages.
The [compiler](src/compiler.ts) emits `initial`, `screens` and
`scenario(message, state)`. It generates a switch for each step's allowed
messages and emits store, time, router and HTTP effects. Dispatch `start` to begin.

A **Custom node** waits for input from your application, which supplies its UI.
Its URL is optional. A local path such as `/orders/review` emits a router
effect for `#/orders/review` on entry. Leave it empty to keep the current URL.
The exported `customSteps` lists the IDs, names, paths, chosen icons and
messages for your nodes. For example, when
`state.step` matches Review order, your app can dispatch
`{ id: "order.approved" }` to continue. A node with no outgoing messages is
a terminal step. A **Custom page** is a routed screen with navigation actions.

Studio edits the graph and shows its source. Use **Export → Pavlus handler**
to integrate the TypeScript module with your own app. **Export → Scenario**
saves an editable JSON file. To compile a saved scenario from this directory,
run

```sh
node compile.ts path/to/scenario.json > scenario.ts
```

**Export → Standalone app** is available for graphs that use only built-in
steps and pages. It downloads an offline HTML demo with simulated HTTP and
disposable accounts. It uses `demo@example.com` and `pavlus` as test credentials.
A graph containing a Custom node requires a host application to supply its
messages, so Studio offers TypeScript and JSON exports for that graph.

## Verify

From this directory, run `npm run typecheck`, `npm test` and `npm run build`.
With the dev server running, run `npm run test:browser` in a second terminal.
Install Chromium with `npx playwright install chromium` if needed.
Set `STUDIO_URL` to target a different local server, including Vite preview.
