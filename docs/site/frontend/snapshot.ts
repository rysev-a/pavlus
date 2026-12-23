import { lifetimeOf, type Plugin, viewOf } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import { mountComponent } from "../shared/mount.ts";
import {
  paths,
  benchmark,
  type Results,
  type Config,
} from "./snapshot-bench.ts";
import template from "./snapshot.pavlus";

const host = document.getElementById("snapshot-bench")!;
const ru = document.documentElement.lang === "ru";
const sizes = [1000, 10000, 100000];
const empty = { results: [] as Results[], selected: 0, failed: false };
const initial = { size: 0, scenario: "both", busy: false, ...empty };
const time = (ms: number) =>
  (ms < 0.01 ? "<0.01" : ms.toFixed(2)) + (ru ? " мс" : " ms");
const count = (n: number) => n.toLocaleString(ru ? "ru-RU" : "en-US");
const view = viewOf(template, {
  select({ busy, failed, results, selected }: typeof initial) {
    const result = results.find((row) => row.size === selected);
    const summary = results.map((row) => ({
      size: row.size,
      count: count(row.size),
      times: paths.map((key) => ({
        key,
        ms: time(row.times[key].total).split(" ")[0],
      })),
      active: String(row === result),
    }));
    const labels = {
      total: ru ? "До получения патчей" : "Time to patches",
      main: ru ? "На основном потоке" : "Main thread work",
      compute: ru ? "Вычисление и декодирование" : "Diff and decoding",
    };
    const metrics = (["total", "main", "compute"] as const).map((id) => {
      const peak = result
        ? Math.max(...paths.map((key) => result.times[key][id]))
        : 0;
      return {
        id,
        name: labels[id],
        rows: paths.map((key) => {
          const worker = key.endsWith("Worker");
          const ms = result?.times[key][id] ?? 0;
          return {
            key,
            name:
              (key.startsWith("ts") ? "TS" : "Wasm") +
              " · " +
              (worker ? "Worker" : ru ? "Основной" : "Main"),
            time: result ? time(ms) : "—",
            style:
              "background:" +
              (worker ? "#00846c" : "#2453ce") +
              ";width:" +
              (peak ? (100 * ms) / peak : 0) +
              "%",
          };
        }),
      };
    });
    const label = busy
      ? ru
        ? "Замер…"
        : "Running…"
      : ru
        ? "Запустить тест"
        : "Run benchmark";
    const status = failed
      ? ru
        ? "Ошибка проверки. Откройте страницу по HTTP и повторите тест."
        : "Benchmark failed. Open this page over HTTP and retry."
      : busy
        ? ru
          ? "Сравниваем патчи в обоих потоках…"
          : "Comparing patches on both threads…"
        : result
          ? (ru ? "Патчи совпали · " : "Patches match · ") +
            Math.round(result.bytes / 1024) +
            (ru ? " КиБ · Медиана 6 замеров" : " KiB · Median of 6 runs")
          : ru
            ? "Тест выполняется локально в браузере."
            : "Run locally in this browser.";
    return {
      busy,
      label,
      status,
      metrics,
      summary,
      compare: summary.length > 1,
      patches: result ? JSON.stringify(result.patches) : "",
    };
  },
})!;

const runner: Plugin = {
  handle(effect, dispatch) {
    if (effect.type !== "run") return;
    const signal = lifetimeOf(dispatch)?.signal ?? new AbortController().signal;
    const { size, scenario } = effect.config as Config;
    async function run() {
      for (const n of size ? [size] : sizes) {
        const payload = await benchmark(
          { size: n, scenario },
          host.dataset.wasm!,
          host.dataset.worker!,
          signal,
        );
        signal.throwIfAborted();
        dispatch({ id: "sample", payload });
      }
      dispatch({ id: "done" });
    }
    run().catch((error) => {
      if (!signal.aborted) {
        console.error(error);
        dispatch({ id: "failed" });
      }
    });
  },
};
mountComponent(
  host,
  initial,
  view,
  (msg, state) => {
    switch (msg.id) {
      case "size":
        return [store.merge({ ...empty, size: Number(msg.event?.value) })];
      case "scenario":
        return [store.merge({ ...empty, scenario: String(msg.event?.value) })];
      case "run":
        return state.busy
          ? []
          : [
              store.merge({ ...empty, busy: true }),
              {
                plugin: "benchmark",
                type: "run",
                config: { size: state.size, scenario: state.scenario },
              },
            ];
      case "sample": {
        const row = msg.payload as Results;
        return [
          store.merge({ results: [...state.results, row], selected: row.size }),
        ];
      }
      case "inspect":
        return [store.set("selected", Number(msg.payload))];
      case "done":
        return [store.set("busy", false)];
      case "failed":
        return [store.merge({ busy: false, failed: true })];
      default:
        return [];
    }
  },
  ["benchmark", runner],
);
