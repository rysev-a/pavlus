function reader() {
  let names = [];
  return async (data) => {
    if (typeof data !== "string") {
      const name = names.shift();
      cache.set(name, await decode(name, data, true));
      return;
    }
    const frame = JSON.parse(data);
    if (names.length) throw Error("Missing module");
    if (frame.load) names = frame.load;
    else return frame;
  };
}
