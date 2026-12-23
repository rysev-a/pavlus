export class Http {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
  }

  subscribe(next) {
    this.next = next;
  }

  async handle({ id, path }) {
    const response = await fetch(this.baseUrl + path);
    this.next({ id, payload: await response.json() });
  }
}
