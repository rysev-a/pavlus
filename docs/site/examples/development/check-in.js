export function checkIn(message, state) {
  if (message.id !== "loaded") return [];
  const { show, count } = message.payload;
  if (show !== state.openShow) return [];

  return [
    { plugin: "store", type: "set", value: { ...state, count } },
    { plugin: "screen", type: "show", value: count },
  ];
}
