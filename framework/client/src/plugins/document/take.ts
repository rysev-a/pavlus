import type { Message } from "../../core/types.ts";

/**
 * A page embedded in an app lives under a name: the app addresses it through
 * the names it sits behind (`fs.gotPrefix` for the page `fs` under the root).
 * Its own events go out with the prefix in front, and messages a drawing it
 * mounted (an svg plot) dispatch have to carry the whole path to reach it —
 * so the page needs to know its prefix, and a message that arrives addressed
 * to it can be taken apart into the prefix and the page's own message again.
 *
 * Both are this one pure function; there is no plugin in it. The plugin that
 * delivers the answer (the `prefix` effect of the document plugin) dispatches
 * what it computes.
 */

export interface TakenMessage {
  /** How the parent addresses this page (`"fs."`); `""` at the top of the app. */
  prefix: string;
  /** The message with the prefix taken off: the page's own again. */
  message: Message;
}

/**
 * Takes a message addressed through a name (`"fs.gotPrefix"` for the name
 * `"gotPrefix"`) apart: whether it ends with the name at all, the prefix
 * before it, and the message without the prefix. `undefined` when the message
 * is not addressed to this page.
 */
export function takeMessage(
  msg: Message,
  name: string,
): TakenMessage | undefined {
  if (!msg.id.endsWith(name)) return undefined;
  const prefix = msg.id.slice(0, msg.id.length - name.length);
  return { prefix, message: { ...msg, id: msg.id.slice(prefix.length) } };
}
