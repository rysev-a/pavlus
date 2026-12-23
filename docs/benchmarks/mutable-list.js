import view from "./rows.pavlus";
export {
  mutableStore,
  originalStore,
  hybridCopyAt,
  burstPolicy,
} from "./mutable-store.js";

// Experimental specialization of rows.pavlus. Each paint accepts a batch
// of name edits or one structural write. Indices refer to that paint.
export const template = {
  ...view,
  update({ rows }, operations) {
    if (operations.length > 1 && operations.some((op) => op.type !== "set"))
      throw Error("Commit structural writes separately");
    return operations.map((op) => {
      if (op.type === "set") {
        const i = op.path[1];
        const row = rows[i];
        return {
          op: "text",
          at: [0, i, 0],
          id: "#" + row.id + "3",
          text: row.name,
        };
      }
      const at = [0];
      const position = { first: true, start: 0, width: 1 };
      if (op.type === "remove") {
        const source = op.path[1];
        const id = "#" + op.removedId + "2";
        return {
          op: "remove",
          at,
          from: id,
          to: id,
          rows: { ...position, source, last: source === rows.length },
        };
      }
      const i = op.type === "move" ? op.to : op.index;
      const anchor = rows[i + 1];
      const place = anchor
        ? { before: "#" + anchor.id + "2" }
        : { parent: "0" };
      if (op.type === "insert") {
        const nodes = view.render({ rows: [rows[i]] })[0].children;
        return {
          op: "insert",
          at,
          nodes,
          ...place,
          rows: { ...position, before: i },
        };
      }
      if (op.type !== "move") throw Error("Unsupported operation");
      const id = "#" + rows[i].id + "2";
      const before = op.from < i ? i + 1 : i;
      return {
        op: "move",
        at,
        from: id,
        to: id,
        ...place,
        rows: {
          ...position,
          source: op.from,
          last: op.from === rows.length - 1,
          before,
        },
      };
    });
  },
};
