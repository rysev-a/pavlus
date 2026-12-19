import { type Message } from "@pavlus/client";
import { storeEffector as store } from "@pavlus/client/plugins/store";
import view from "./input.pavlus";
import "./input.css";

const initial = { email: "", valid: false };
function dispatch({ id, event }: Message) {
  if (id !== "edit") return [];
  const email = String(event?.value ?? "");
  return [
    store.merge({ email, valid: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) }),
  ];
}

export default { view, initial, dispatch };
