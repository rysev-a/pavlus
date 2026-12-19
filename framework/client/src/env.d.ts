/** Types for importing templates: `import view from "./page.pavlus"`. */
declare module "*.pavlus" {
  import type { View } from "@pavlus/client";
  export const render: View["render"];
  export const diff: View["diff"];
  export const meta: NonNullable<View["meta"]>;
  export const template: View;
  export default template;
}
