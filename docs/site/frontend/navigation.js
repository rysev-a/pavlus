(() => {
  const sections = document.querySelector("header.site .section-links");
  const toggle = sections.querySelector(".lab-toggle");
  const labs = document.getElementById("compiler-labs");

  function showEdges() {
    sections.classList.toggle("more-left", sections.scrollLeft > 1);
    sections.classList.toggle(
      "more-right",
      sections.scrollWidth - sections.clientWidth > sections.scrollLeft + 1,
    );
  }

  // Keep the selected route visible without moving the document.
  const size = new ResizeObserver(() => {
    showEdges();
    const current = sections.querySelector('[aria-current="page"]');
    if (!current || sections.scrollWidth <= sections.clientWidth) return;
    const link = current.getBoundingClientRect();
    const strip = sections.getBoundingClientRect();
    if (link.left < strip.left || link.right > strip.right)
      sections.scrollLeft +=
        link.left - strip.left + (link.width - strip.width) / 2;
  });
  size.observe(sections);

  function positionLabs() {
    const button = toggle.getBoundingClientRect();
    labs.style.top = button.bottom + 5 + "px";
    labs.style.left =
      Math.max(8, Math.min(button.left - 70, innerWidth - 192)) + "px";
  }
  labs?.addEventListener("beforetoggle", positionLabs);
  sections.addEventListener("scroll", () => {
    showEdges();
    if (labs?.matches(":popover-open")) positionLabs();
  });
  if (labs) window.addEventListener("resize", positionLabs);
})();
