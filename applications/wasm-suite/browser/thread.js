export default function thread(message, state, children) {
  switch (message.id) {
    case "preview":
      return [
        { plugin: "composer", type: "busy", value: true },
        {
          plugin: "modules",
          type: "load",
          name: "preview",
          onSuccess: "preview.ready",
          onError: "preview.failed",
        },
      ];
    case "preview.ready":
      return [
        { plugin: "composer", type: "busy", value: false },
        { plugin: "composer", type: "read" },
      ];
    case "preview.failed":
      return [
        { plugin: "composer", type: "busy", value: false },
        { plugin: "ws", type: "notice", text: "Preview unavailable. Try again." },
      ];
    case "composer.draft":
      return children.preview?.({ id: "open", draft: message.draft }) ?? [];
    case "preview.close":
      return [
        { plugin: "modules", type: "unload", name: "preview" },
        { plugin: "composer", type: "focus" },
      ];
    case "paint":
      return state.quote && state.quote.id !== message.previous.quote?.id
        ? [{ plugin: "composer", type: "focus" }]
        : [];
    case "composer.typing":
      return [{ plugin: "ws", type: "send", data: { id: "typing" } }];
    case "quote":
    case "vote":
    case "reply":
    case "bookmark":
    case "accept":
      return [{ plugin: "ws", type: "event", message }];
    default:
      return [];
  }
}
