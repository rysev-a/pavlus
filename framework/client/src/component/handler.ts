import type { AppFn } from "@pavlus/devtools/host";
import type { Effect, Message } from "@pavlus/core";

/** An object that handles messages through a `dispatch(message, state)` method. */
interface DispatchLike<S> {
  dispatch(message: Message, state: S): Effect[];
}

/** A client component can be a function or an instance with a dispatch method. */
export type ComponentLike<S = any> = AppFn<S> | DispatchLike<S>;

const handlers = new WeakMap<object, AppFn>();

/** Adapt a client component once, preserving its receiver across calls. */
export function toHandler<S = any>(c: ComponentLike<S>): AppFn<S> {
  if (typeof c === "function") {
    // a class of dispatchers: the prototype has the method, instances use it
    if (
      typeof (c.prototype as DispatchLike<S> | undefined)?.dispatch ===
      "function"
    ) {
      throw new Error(
        `pavlus: ${c.name} is a class: pass an instance (new ${c.name}()), not the class`,
      );
    }
    return c;
  }
  if (
    c === null ||
    typeof c !== "object" ||
    typeof (c as DispatchLike<S>).dispatch !== "function"
  ) {
    const kind =
      c === null || (typeof c !== "object" && typeof c !== "function")
        ? String(c)
        : Object.getPrototypeOf(c) === Object.prototype
          ? "a plain object (defineComponent is gone: write a class that extends Component)"
          : `an instance of ${Object.getPrototypeOf(c)?.constructor?.name ?? "an unknown class"}, which does not extend Component`;
    throw new Error(
      `pavlus: a component is a function or an instance of a class extending Component, got ${kind}`,
    );
  }
  let handler = handlers.get(c);
  if (!handler) {
    handler = (message, state) => c.dispatch(message, state);
    handlers.set(c, handler);
  }
  return handler;
}
