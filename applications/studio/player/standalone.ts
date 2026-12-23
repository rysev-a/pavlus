import { play, type Scenario } from "./player.ts";
export function mount(plan: Scenario) {
  play(document.querySelector("main")!, plan);
}
