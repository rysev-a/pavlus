function fileExplorer(root: HTMLElement) {
  const select = root.querySelector<HTMLSelectElement>(".shop-filename select")!;
  const label = root.querySelector(".shop-filename code")!;
  const copy = root.querySelector<HTMLButtonElement>(".shop-filename button")!;
  const buttons = root.querySelectorAll<HTMLButtonElement>("button[data-file]");
  const sources = new Map(Array.from(root.querySelectorAll("pre[data-source]"),
    source => [source.getAttribute("data-source")!, source]));
  const copyLabel = copy.textContent;
  let reset: ReturnType<typeof setTimeout>;
  let current = label.textContent!;
  select.value = current;

  function show(path: string) {
    const source = sources.get(path);
    if (!source) return;
    sources.get(current)!.setAttribute("hidden", "");
    source.removeAttribute("hidden");
    source.scrollTop = 0;
    current = path;
    label.textContent = path;
    select.value = path;
    copy.textContent = copyLabel;
    for (const button of buttons) {
      const selected = button.dataset.file === path;
      button.setAttribute("aria-pressed", String(selected));
      if (selected) {
        const tree = button.closest<HTMLElement>(".shop-files")!;
        for (let folder = button.closest("details"); folder; folder = folder.parentElement!.closest("details")) {
          folder.open = true;
        }
        const bounds = tree.getBoundingClientRect();
        const row = button.getBoundingClientRect();
        if (row.top < bounds.top || row.bottom > bounds.bottom)
          tree.scrollTop += row.top - bounds.top - bounds.height / 2;
      }
    }
  }

  for (const button of buttons)
    button.addEventListener("click", () => show(button.dataset.file!));
  select.addEventListener("change", () => show(select.value));
  copy.addEventListener("click", async () => {
    const path = current;
    const lines = sources.get(path)!.querySelectorAll(".line");
    try {
      await navigator.clipboard.writeText(Array.from(lines, line => line.textContent).join("\n"));
      if (current === path) copy.textContent = "Copied";
    } catch {
      if (current === path) copy.textContent = "Copy failed";
    }
    clearTimeout(reset);
    reset = setTimeout(() => { copy.textContent = copyLabel; }, 1800);
  });

  return { show, current: () => current };
}

// The same-origin preview runs the standalone example. The explorer reads
// the active link so that the shop needs no knowledge of the surrounding docs.
export function shopExplorer() {
  const root = document.querySelector<HTMLElement>("#shop-result .shop-workspace")!;
  const frame = root.querySelector<HTMLIFrameElement>("#shop-preview")!;
  const open = root.querySelector<HTMLAnchorElement>("#open-shop")!;
  const response = root.querySelector<HTMLButtonElement>("#show-response")!;
  const files = fileExplorer(root);
  let endpoint = "api/customers";
  response.addEventListener("click", () => files.show(endpoint));

  fileExplorer(document.querySelector<HTMLElement>("#core-files")!);
  const routed = document.querySelector<HTMLElement>("#routed-result")!;
  const routedFiles = fileExplorer(routed);
  document.querySelector("#shop-router .layout-file")!.addEventListener("click", () => {
    routedFiles.show("routed/templates/layout.html");
    const source = routed.querySelector<HTMLElement>("pre[data-source]:not([hidden])")!;
    source.focus({ preventScroll: true });
    source.scrollIntoView({ block: "center" });
  });
  const layers = document.querySelector<HTMLElement>("#layers-result")!;
  const layerFiles = fileExplorer(layers);
  layers.querySelector(".shop-toolbar button")!.addEventListener("click", () => {
    layerFiles.show("products/api/products");
  });

  function sync() {
    const link = frame.contentDocument?.querySelector<HTMLAnchorElement>("a[aria-current]");
    if (!link) return;
    endpoint = "api/" + link.dataset.table;
    response.textContent = "GET /" + endpoint;
    open.href = link.href;
    if (files.current().startsWith("api/")) files.show(endpoint);
  }
  const observer = new MutationObserver(sync);
  function followPreview() {
    observer.disconnect();
    const nav = frame.contentDocument?.querySelector("nav");
    if (nav) observer.observe(nav, { subtree: true, attributeFilter: ["aria-current"] });
    sync();
  }
  frame.addEventListener("load", followPreview);
  followPreview();
}
