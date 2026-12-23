export class Http {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
  }

  subscribe(next) {
    this.next = next;
  }

  async handle(path) {
    const response = await fetch(this.baseUrl + path);
    this.next({ id: "loaded", payload: await response.json() });
  }
}
