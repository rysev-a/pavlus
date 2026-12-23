export type Model = { rows: { id: number; name: string }[] };
export const scenarios = ["both", "edit", "same"] as const;
export type Scenario = (typeof scenarios)[number];

// Every update is a fresh snapshot, including the records that did not change.
export function snapshot(
  size: number,
  scenario: Scenario,
  changed: boolean,
): Model {
  const rows = Array.from({ length: size }, (_, i) => ({
    id: i + 1,
    name: "Row " + (i + 1),
  }));
  if (changed && scenario !== "same") rows[1].name = "Edited";
  if (changed && scenario === "both") rows.unshift(rows.pop()!);
  return { rows };
}
