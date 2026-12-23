import { type Message } from "@pavlus/client";
import view from "./progress.pavlus";
import "./progress.css";

const initial = { percent: 75 };
function dispatch(_message: Message) {
  return [];
}

export default { view, initial, dispatch };
