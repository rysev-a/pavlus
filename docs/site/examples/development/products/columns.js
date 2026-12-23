export const columns = {
  products: [
    { label: "Name", value: product => product.name },
    { label: "Price", value: product => "$" + product.price.toFixed(2) },
    { label: "Stock", value: product => product.stock },
  ],
  shops: [
    { label: "Shop", value: shop => shop.name },
    { label: "City", value: shop => shop.city },
    { label: "Email", value: shop => shop.email },
  ],
  users: [
    { label: "User", value: user => user.name },
    { label: "Role", value: user => user.role },
    { label: "Status", value: user => user.status },
  ],
  roles: [
    { label: "Role", value: role => role.name },
    { label: "Scope", value: role => role.scope },
    { label: "Access", value: role => role.access },
  ],
  permissions: [
    { label: "Action", value: permission => permission.action },
    { label: "Resource", value: permission => permission.resource },
    { label: "Allowed roles", value: permission => permission.roles },
  ],
  customers: [
    { label: "Customer", value: row => row.name },
    { label: "City", value: row => row.city },
    { label: "Reviews", value: row => row.reviews },
  ],
  orders: [
    { label: "Order", value: row => row.number },
    { label: "Shop", value: row => row.shop },
    { label: "Status", value: row => row.status },
  ],
  categories: [
    { label: "Category", value: row => row.name },
    { label: "Products", value: row => row.products },
    { label: "Stock", value: row => row.stock },
  ],
  brands: [
    { label: "Brand", value: row => row.name },
    { label: "Product", value: row => row.product },
    { label: "Warranty (months)", value: row => row.warranty },
  ],
  reviews: [
    { label: "Product", value: row => row.product },
    { label: "Author", value: row => row.author },
    { label: "Rating", value: row => row.rating },
  ],
  sessions: [
    { label: "User", value: row => row.user },
    { label: "Browser", value: row => row.browser },
    { label: "Status", value: row => row.status },
  ],
  warehouses: [
    { label: "Warehouse", value: row => row.name },
    { label: "City", value: row => row.city },
    { label: "Stock", value: row => row.stock },
  ],
  deliveries: [
    { label: "Delivery", value: row => row.number },
    { label: "Destination", value: row => row.destination },
    { label: "Status", value: row => row.status },
  ],
  transfers: [
    { label: "From", value: row => row.from },
    { label: "To", value: row => row.to },
    { label: "Units", value: row => row.units },
  ],
};
