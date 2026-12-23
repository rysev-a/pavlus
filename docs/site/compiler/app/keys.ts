import { compilePlaces } from "./position.ts";

export const label = compilePlaces("strong {name}");
export const card = compilePlaces(
  `import Label from "./Label.pavlus"
article
  +Label(name=item.name)
if item.detail
  small {item.detail}`,
  { components: { Label: label.view } },
);
export const board = compilePlaces(
  `import Card from "./Card.pavlus"
main
  h2 Team
  for row in rows key row.id
    +Card(item=row)
  footer {summary}`,
  { components: { Card: card.view } },
);

export type Scenario = "move" | "other" | "grow" | "insert" | "remove";
type Row = { id: number; name: string; detail?: string };
export function locations(rows: Row[]) {
  // The h2 occupies child 0. No row consumes a wrapper or a marker.
  let start = 1;
  return rows.map((item) => {
    const width = card.view.size({ item });
    const range = { item, start, width };
    start += width;
    return range;
  });
}

export function example(scenario: Scenario, count: number) {
  const rows: Row[] = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: ["Ada", "Ben", "Cleo"][i] ?? `User ${i + 1}`,
  }));
  rows[count - 1] = { id: count, name: "Dani", detail: "Design" };
  const changed = rows.slice();
  switch (scenario) {
    case "move":
    case "other":
      changed.unshift(changed.pop()!);
      break;
    case "grow":
      changed[0] = { ...rows[0], detail: "Sales" };
      break;
    case "insert":
      changed.unshift({ id: count + 1, name: "Eli" });
      break;
    case "remove":
      changed.shift();
      break;
  }
  const original = scenario === "move" ? rows[count - 1] : rows[1];
  const edited = { ...original, name: scenario === "move" ? "Dana" : "Mira" };
  changed[changed.indexOf(original)] = edited;
  const prev = { rows, summary: "Team directory" };
  const next = { ...prev, rows: changed };
  const before = locations(rows);
  const after = locations(changed);
  const local = label.view.diff({ name: original.name }, { name: edited.name });
  const parent = card.view.diff({ item: original }, { item: edited });
  const orders = board.view.diff(prev, next);
  return { prev, next, before, after, original, edited, local, parent, orders };
}

export type Example = ReturnType<typeof example>;
