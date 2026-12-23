import { memo } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { immutable } from "./model.js";

const Chart = memo(function Chart({ bars }) {
  return (
    <div className="bars">
      {bars.map((bar) => (
        <i key={bar.id} style={{ height: bar.height + "%" }} />
      ))}
    </div>
  );
});

function Dashboard({ data }) {
  return (
    <section className="traffic">
      <div className="metrics">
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
      <Chart bars={data.bars} />
      {data.alert && <aside>High error rate</aside>}
    </section>
  );
}

export function mount(root, mode, initial) {
  const app = createRoot(root);
  const render = (data) =>
    flushSync(() => app.render(<Dashboard data={data} />));
  render(initial);
  return immutable(initial, mode, render);
}
