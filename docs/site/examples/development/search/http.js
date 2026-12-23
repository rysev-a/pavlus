export async function findUser(email, signal) {
  const query = new URLSearchParams({ email });
  const response = await fetch("/api/users?" + query, { signal });
  if (!response.ok) throw new Error(response.statusText);
  return response.json();
}

export class Http {
  constructor(find = findUser) {
    this.find = find;
  }

  subscribe(next) {
    this.next = next;
  }

  async handle({ op, id, email }) {
    this.controller?.abort();
    if (op === "abort") return;

    this.controller = new AbortController();
    const signal = this.controller.signal;
    let user;
    try {
      user = await this.find(email, signal);
    } catch {
      if (!signal.aborted) this.next({ id: "failed" });
      return;
    }
    if (!signal.aborted) this.next({ id, payload: user });
  }

  dispose() {
    this.controller?.abort();
  }
}
