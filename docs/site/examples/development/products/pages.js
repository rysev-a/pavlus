export const sections = [
  {
    prefix: "market",
    area: "public",
    pages: [
      { path: "products", title: "Products", table: "products" },
      { path: "shops", title: "Shops", table: "shops" },
      { path: "users", title: "Users", table: "customers" },
      { path: "orders", title: "Orders", table: "orders" },
      { path: "categories", title: "Categories", table: "categories" },
      { path: "brands", title: "Brands", table: "brands" },
      { path: "reviews", title: "Reviews", table: "reviews" },
    ],
  },
  {
    prefix: "admin/auth",
    area: "admin",
    pages: [
      { path: "users", title: "Users", table: "users" },
      { path: "roles", title: "Roles", table: "roles" },
      { path: "permissions", title: "Permissions", table: "permissions" },
      { path: "sessions", title: "Sessions", table: "sessions" },
    ],
  },
  {
    prefix: "admin/stock",
    area: "admin",
    pages: [
      { path: "warehouses", title: "Warehouses", table: "warehouses" },
      { path: "deliveries", title: "Deliveries", table: "deliveries" },
      { path: "transfers", title: "Transfers", table: "transfers" },
    ],
  },
];
