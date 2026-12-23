export class Timer {
  subscribe(next) {
    this.next = next;
  }

  handle({ op, message }) {
    clearTimeout(this.timeout);
    if (op === "start") {
      this.timeout = setTimeout(() => this.next(message), 350);
    }
  }

  dispose() {
    clearTimeout(this.timeout);
  }
}
