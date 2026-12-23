export class Store {
  state = { completed: 0 };

  injectMessage() {
    return this.state;
  }

  handle({ key, data }) {
    this.state = { ...this.state, [key]: data };
  }
}
