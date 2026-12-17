import type { NavGroup } from "../../registry.ts";

// Each thumbnail uses the same component styles and theme as its live example.
export function homeProps(s: {
  nav: NavGroup[];
  root: string;
  catalogQuery: string;
}) {
  const query = s.catalogQuery.trim().toLowerCase();
  const nav = s.nav
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) =>
          (group.title + " " + item.title + " " + item.path.slice(1))
            .toLowerCase()
            .includes(query),
        )
        .map((item) => ({
          ...item,
          href: s.root + item.path,
          sample: { [item.path.slice(1).replaceAll("-", "_")]: true },
        })),
    }))
    .filter((group) => group.items.length > 0);
  return {
    nav,
    query: s.catalogQuery,
    count: nav.reduce((sum, g) => sum + g.items.length, 0),
    empty: !nav.length,
  };
}
