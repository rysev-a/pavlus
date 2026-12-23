// Generated from HTML by core/templating.js
function element(tag, children, attrs = {}, events = {}) {
  return { tag, children, attrs, events };
}

export function render0(data) {
  return element("li", [data["text"]]);
}

export function template(data) {
  return [...data["entries"].map(render0)];
}
