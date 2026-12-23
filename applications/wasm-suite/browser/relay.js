// Screens that delegate every template binding to the Rust handler.
export default function relay(message) {
  return message.payload ? [{ plugin: "ws", type: "event", message }] : [];
}
