# Pavlus UI kit

[Open the gallery](https://alexeirysev.dev/pavlus/ui-kit/) and try the controls directly in the previews. Select **Code** to open an example. Each source tab shows a complete file and its path. **Reset** restores that preview's initial state.

| Section | Live examples |
| --- | --- |
| [12 elements](src/elements) | Button, avatar group, status badges, text field, segmented control, switch, checkbox, slider, star rating, select, stepper, progress ring |
| [5 blocks](src/blocks) | Task list, activity chart, team access, notification settings, feedback form |
| [2 templates](src/templates) | Project dashboard, workspace settings |

## Language

Use the globe in the kit header to choose English, Русский or Español. English is the default. The browser remembers the choice when local storage is available. You can switch while editing a preview. The selected file, form values and task progress stay in place.

The source viewer and ZIP include `labels.ts` with the selected language for the example and its children. The code and filenames stay the same. Edit the labels to adapt the example to your own project.

## Use an example

1. Start a [Pavlus frontend](../../docs/site/README.md) with the Pavlus Vite plugin and a `<div id="app"></div>` mount point.
2. Open **Code** and use **Download ZIP** to get all the sources, or copy files individually. Keep the paths shown above the code. A template includes its blocks and their elements.
3. Use the supplied `main.ts` as the entry point for a standalone preview. It mounts the view and connects DOM and store effects. `base.css` supplies the page styles. In an existing app you can embed the component and keep your own root and page styles.

The examples use local sample data. Reloading the page resets edits. The feedback form keeps responses in memory.

## Develop the kit

Use Node.js 24 and stable Rust from the repository root.

~~~sh
npm ci
rustup target add wasm32-unknown-unknown
npm run docs:dev
~~~

Open [the local kit](http://localhost:5198/ui-kit). The site shares its header with the [documentation](../../docs/site). The [gallery](src/app.pavlus) and [router](src/base-window.ts) support both `/ui-kit` locally and `/pavlus/ui-kit` on GitHub Pages.

~~~sh
npm test -w @pavlus/ui-kit
npm run typecheck -w @pavlus/ui-kit
npm run docs:build
UI_KIT_BASE=/pavlus/ npm run build -w @pavlus/ui-kit
~~~

See [Authoring](AUTHORING.md) to change a demo. Flow Studio and Visual Builder now live in [Diagram Programming](../../applications/diagram-programming).
