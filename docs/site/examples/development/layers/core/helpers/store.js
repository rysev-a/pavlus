export class Store {
  subscribe(next) {
    this.next = next;
  }

  handle({ key, data }) {
    this[key] = data;
  }
}
