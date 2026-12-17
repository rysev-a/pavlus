export default function board() {
  return {
    name: "board",
    init({ root, signal, dispatch }) {
      root.addEventListener(
        "dragstart",
        (e) => {
          const card = e.target.closest("[data-deal]");
          if (card) e.dataTransfer.setData("text/pavlus", card.dataset.deal);
        },
        { signal },
      );
      root.addEventListener(
        "dragover",
        (e) => {
          if (e.target.closest("[data-stage]")) e.preventDefault();
        },
        { signal },
      );
      root.addEventListener(
        "drop",
        (e) => {
          const lane = e.target.closest("[data-stage]");
          const key = Number(e.dataTransfer.getData("text/pavlus"));
          if (!lane || !key) return;
          e.preventDefault();
          dispatch({ id: "move", payload: { key, fields: { stage: lane.dataset.stage } } });
        },
        { signal },
      );
    },
  };
}
