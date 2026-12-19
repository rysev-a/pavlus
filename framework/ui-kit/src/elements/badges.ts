import { type Message } from "@pavlus/client";
import view from "./badges.pavlus";
import "./badges.css";

const initial = {};
function dispatch(_message: Message) {
  return [];
}

export default { view, initial, dispatch };
