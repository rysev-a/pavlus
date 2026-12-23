export class Dom {
  constructor(root) {
    this.root = root;
  }

  subscribe(next) {
    this.next = next;
  }

  handle({ op, target, nodes }) {
    const parent = target ? this.root.querySelector(target) : this.root;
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
      element.setAttribute(name, value);
    }
    for (const [event, message] of Object.entries(node.events)) {
      element.addEventListener(event, () => this.next(message));
    }
    for (const child of node.children) {
      element.append(this.create(child));
    }
    return element;
  }
}
