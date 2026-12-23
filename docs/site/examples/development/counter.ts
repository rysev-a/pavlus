import type { Message } from "@pavlus/client";
import { ComponentWithStateAndView } from "./state-view.ts";

export type Count = { count: number };
export const initial = { count: 4 };

export class Counter extends ComponentWithStateAndView<Count> {
  calculateNextState(message: Message, prev: Count): Count {
    switch (message.id) {
      case "increment":
        return { count: prev.count + 1 };
      case "decrement":
        return { count: prev.count - 1 };
      case "reset":
        return prev.count === initial.count ? prev : initial;
      default:
        return prev;
    }
  }
}
