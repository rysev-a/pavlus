// Scroll only the outline. scrollIntoView() could also move the article.
export function revealSection(link: HTMLAnchorElement) {
  const menu = link.parentElement!;
  const bounds = menu.getBoundingClientRect();
  const item = link.getBoundingClientRect();
  if (item.top < bounds.top || item.bottom > bounds.bottom)
    menu.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2;
}

export function setupOutline(signal?: AbortSignal) {
  const menu = document.querySelector<HTMLElement>(".menu.doc-tree");
  if (!menu || !("showPopover" in menu)) return;

  // Keep the same links, current section and Pavlus routes at both widths.
  const compact = matchMedia("(max-width: 1080px)");
  const revealCurrent = () => {
    const current = menu.querySelector<HTMLAnchorElement>("a[aria-current]");
    if (current) revealSection(current);
  };
  const layout = () => {
    menu.popover = compact.matches ? "auto" : null;
    if (!compact.matches) revealCurrent();
  };
  layout();
  compact.addEventListener("change", layout, { signal });
  menu.addEventListener("toggle", () => {
    if (menu.matches(":popover-open")) revealCurrent();
  }, { signal });
  menu.addEventListener("click", ({ target }) => {
    if (menu.popover && target instanceof Element && target.closest("a[href]"))
      menu.hidePopover();
  }, { signal });
}
