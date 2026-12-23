// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function render0(data) {
  return element("button", [data["label"]], {"type": "button", "aria-current": data["current"]}, {"click": { id: "go", payload: data["path"] }});
}

export function template(data) {
  return [
    element("nav", [
      ...data["links"].map(render0),
      ...(data["market"] ? [element("button", ["Administration"], {"type": "button"}, {"click": { id: "go", payload: data["adminPath"] }})] : [])
    ])
  ];
}
