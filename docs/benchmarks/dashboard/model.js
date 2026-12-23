// One day of traffic at hourly, quarter-hourly or one-minute resolution.
export const operations = ["metric", "tick", "alert", "refresh"];

/** @param {number} id @param {number} step */
function height(id, step) {
  return (
    12 +
    Math.round(34 * (1 + Math.sin(id * 0.55 + step))) +
    ((id * 17 + step * 11) % 18)
  );
}

/** @param {number} size */
export function dashboard(size, step = 0) {
  return {
    requests: 24560 + step * 13,
    online: 312 + step,
    latency: 42 + ((step * 7) % 31),
    errors: step % 5,
    alert: false,
    bars: Array.from({ length: size }, (_, id) => ({
      id,
      height: height(id, step),
    })),
  };
}

/**
 * A single event produces one commit, even if it changes two places on screen.
 * @param {ReturnType<typeof dashboard>} model
 * @param {string} type
 * @param {number} step
 */
export function command(model, type, step) {
  switch (type) {
    case "metric":
      return { type, online: model.online + 1 };
    case "tick": {
      const index = model.bars.length - 1;
      const next = 12 + ((model.bars[index].height + 17) % 83);
      return { type, requests: model.requests + 13, index, height: next };
    }
    case "alert":
      return { type, alert: !model.alert, errors: model.alert ? 0 : 38 };
    case "refresh":
      return { type, next: dashboard(model.bars.length, step) };
    default:
      throw Error("Unknown dashboard command");
  }
}

/**
 * Prepare snapshots outside the timer. Immutable command adapters call this
 * same reducer inside the timer to include the cost of applying the command.
 * @param {ReturnType<typeof dashboard>} model
 * @param {ReturnType<typeof command>} action
 * @returns {ReturnType<typeof dashboard>}
 */
export function apply(model, action) {
  switch (action.type) {
    case "metric":
      return { ...model, online: action.online };
    case "tick":
      return {
        ...model,
        requests: action.requests,
        bars: model.bars.with(action.index, {
          id: action.index,
          height: action.height,
        }),
      };
    case "alert":
      return { ...model, errors: action.errors, alert: action.alert };
    case "refresh":
      return action.next;
    default:
      throw Error("Unknown dashboard command");
  }
}

export function immutable(initial, mode, render) {
  let model = initial;
  return (input) => {
    model = mode === "snapshot" ? input : apply(model, input);
    return render(model);
  };
}
