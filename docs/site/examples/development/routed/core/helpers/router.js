export class Router {
  constructor(parameter) {
    this.parameter = parameter;
  }

  urlFor(path) {
    const url = new URL(location.href);
    if (this.parameter) url.searchParams.set(this.parameter, path);
    else url.pathname = path;
    return url.href;
  }

  subscribe(next) {
    this.read = () => {
      const url = new URL(location.href);
      const path = this.parameter ? url.searchParams.get(this.parameter) : url.pathname;
      if (path === this.path) return;
      this.path = path;
      next({ id: "route", payload: path });
    };
    window.addEventListener("popstate", this.read);
  }

  handle(path) {
    if (path && path !== this.path) {
      history.pushState(history.state, "", this.urlFor(path));
    }
    this.read();
  }

  dispose() {
    window.removeEventListener("popstate", this.read);
  }
}
