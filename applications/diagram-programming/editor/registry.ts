import type { LookPreset } from "./theming.ts";

export interface Meta {
  title: string;
  group: string;
  description: string;
  /** Position inside its group (default: by title). */
  order?: number;
  /** Templates: the look applied while the page is open. */
  look?: LookPreset;
}
