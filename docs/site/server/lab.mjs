import { JSDOM } from "jsdom";

// Only run our own compiled Pavlus entry at build time. No network resources,
// user templates, browser storage or request parameters enter this window.
export async function renderLab(js, path) {
  const { window } = new JSDOM("<!doctype html><body></body>", {
    url: "https://localhost/docs/" + path,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  try {
    window.structuredClone = structuredClone;
    window.Response = Response;
    window.Headers = Headers;
    window.Request = Request;
    window.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    const mounted = new Promise((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(Error("No initial view for " + path)),
        5000,
      );
      window.renderLesson = (html) => {
        window.clearTimeout(timeout);
        resolve(html);
      };
    });
    window.eval(js);
    return await mounted;
  } finally {
    window.close();
  }
}
