import type { AppFn, Effect, Message, View } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { storeEffector as store } from "@pavlus/client/plugins/store";

// This screen owns its entire state. The view and store use the same next value.
export function effectsFor<S>(view: View<S>, prev: S, next: S): Effect[] {
  if (Object.is(prev, next)) return [];

  const effects: Effect[] = [store.set(next)];
  const patches = view.diff(prev, next);
  if (patches.length) effects.push(DomPlugin.update(patches));
  return effects;
}

export function withStateAndView<S>(
  view: View<S>,
  calculateNextState: (message: Message, prev: S) => S,
): AppFn<S> {
  return (message, prev) => {
    const next = calculateNextState(message, prev);
    return effectsFor(view, prev, next);
  };
}

export abstract class ComponentWithStateAndView<S> {
  readonly view: View<S>;
  readonly dispatch: AppFn<S>;

  constructor(view: View<S>) {
    this.view = view;
    this.dispatch = withStateAndView(view, (message, prev) =>
      this.calculateNextState(message, prev),
    );
  }

  abstract calculateNextState(message: Message, prev: S): S;
}
