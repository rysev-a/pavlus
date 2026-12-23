export const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const all = <T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) => Array.from(root.querySelectorAll<T>(selector));

export function sourceTabs(section: HTMLElement) {
  const tabs = all("button", section.querySelector(".files")!);
  const files = all("pre", section);
  const copy = section.querySelector<HTMLButtonElement>(".copy")!;
  let selected = 0;
  function choose(i: number) {
    selected = i;
    copy.textContent = "Copy";
    tabs.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
    files.forEach((pre, j) => {
      pre.hidden = i !== j;
    });
    const code = files[i];
    const focus = code.querySelector<HTMLElement>(".focus");
    code.scrollTop = focus
      ? Math.max(0, focus.offsetTop - code.clientHeight / 3)
      : 0;
    code.scrollLeft = 0;
  }
  tabs.forEach((b, i) => {
    b.onclick = () => choose(i);
  });
  copy.onclick = async () => {
    const code = files[selected];
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      copy.textContent = "Copied";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      copy.textContent = "Selected";
    }
  };
  choose(0);
}
