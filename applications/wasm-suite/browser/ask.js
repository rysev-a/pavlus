export default function ask(message) {
  if (message.id !== "ask") return [];
  const { fields } = message.payload;
  for (const field of ["title", "tag", "body"]) {
    if (!fields[field].trim())
      return [{ plugin: "dom", type: "invalid", field, reason: "Enter some text here." }];
  }
  return [{ plugin: "ws", type: "event", message }];
}
