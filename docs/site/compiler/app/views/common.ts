import { esc } from "../tour.ts";

/** A titled box with its own scroll. `see` keeps the lit piece in sight. */
export function panel(
  title: string,
  sub: string,
  body: string,
  cls = "",
): string {
  return `<section class="panel ${cls}"><h3>${esc(title)}<small>${esc(sub)}</small></h3><div class="scroll" data-scroll="${esc(title)}">${body}</div></section>`;
}

/** A line between two things with keys; `stage.ts` draws it. */
export function wire(
  from: string,
  to: string,
  cls = "",
  dir: "h" | "v" = "h",
): string {
  return `<i hidden data-wire="${esc(from)}>${esc(to)}" data-cls="${cls}" data-dir="${dir}"></i>`;
}
