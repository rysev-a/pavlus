export default function feed(message) {
  return message.id === "bookmark" ? [{ plugin: "ws", type: "event", message }] : [];
}
