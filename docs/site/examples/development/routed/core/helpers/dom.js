export class Dom {
  constructor(root) {
    this.root = root;
  }

  subscribe(next) {
    this.next = next;
  }

  handle({ op, target, nodes, value }) {
    const parent = target ? this.root.querySelector(target) : this.root;
    if (op === "value") parent.value = value;
    if (op === "replaceChildren") {
      parent.replaceChildren(...nodes.map(node => this.create(node)));
    }
  }

  create(node) {
    if (typeof node === "string" || typeof node === "number") {
      return document.createTextNode(String(node));
    }

    const element = document.createElement(node.tag);
    for (const [name, value] of Object.entries(node.attrs)) {
      if (value != null) element.setAttribute(name, value);
    }
    for (const [event, message] of Object.entries(node.events)) {
      element.addEventListener(event, e => {
        if (node.tag === "a" && event === "click") {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
        }
        if (event === "input") {
          this.next({ ...message, payload: element.value });
          return;
        }
        if (event === "submit") {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(element));
          this.next({ ...message, payload });
        } else {
          this.next(message);
        }
      });
    }
    for (const child of node.children) {
      element.append(this.create(child));
    }
    return element;
  }
}
