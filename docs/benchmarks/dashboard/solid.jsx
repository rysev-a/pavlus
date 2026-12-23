import { batch, For, Show } from "solid-js";
import { render } from "solid-js/web";
import { createStore, reconcile } from "solid-js/store";

export function mount(root, mode, initial) {
  const [data, set] = createStore(initial);
  render(
    () => (
      <section class="traffic">
        <div class="metrics">
          <div>
            Requests<b>{data.requests}</b>
          </div>
          <div>
            Online<b>{data.online}</b>
          </div>
          <div>
            Latency<b>{data.latency} ms</b>
          </div>
          <div>
            Errors<b>{data.errors}</b>
          </div>
        </div>
        <div class="bars">
          <For each={data.bars}>
            {(bar) => <i style={{ height: bar.height + "%" }} />}
          </For>
        </div>
        <Show when={data.alert}>
          <aside>High error rate</aside>
        </Show>
      </section>
    ),
    root,
  );
  if (mode === "snapshot") return (data) => set(reconcile(data, { key: "id" }));
  return (action) =>
    batch(() => {
      switch (action.type) {
        case "metric":
          return set("online", action.online);
        case "tick":
          set("requests", action.requests);
          return set("bars", action.index, "height", action.height);
        case "alert":
          set("errors", action.errors);
          return set("alert", action.alert);
        case "refresh":
          return set(reconcile(action.next, { key: "id" }));
      }
    });
}
