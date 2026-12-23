// Only clear is compared. Populate and exercise the same DOM before each sample.
export function mount(root) {
  const ul = document.createElement("ul");
  root.appendChild(ul);
  return (action) => {
    switch (action.type) {
      case "insert": {
        const batch = document.createDocumentFragment();
        for (const row of action.rows) {
          const li = document.createElement("li");
          li.textContent = row.name;
          batch.appendChild(li);
        }
        ul.appendChild(batch);
        break;
      }
      case "edit":
        ul.children[action.index].firstChild.data = action.name;
        break;
      case "move":
        ul.insertBefore(ul.lastChild, ul.firstChild);
        break;
      case "clear":
        ul.replaceChildren();
        break;
    }
  };
}
