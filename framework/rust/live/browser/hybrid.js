function reader() {
  return async (data, reply) => {
    const frame = JSON.parse(data);
    if (frame.child) return deliverChild(frame, reply);
    if (frame.screen) await loadScreen(frame.screen);
    return frame;
  };
}
