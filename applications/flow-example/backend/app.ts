import type { Message } from "@pavlus/client";
import { handle } from "./projects.ts";

export function app(msg: Message) {
  return handle(msg) ?? [];
}
