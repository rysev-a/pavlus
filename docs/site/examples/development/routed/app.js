import { template as layout } from "./templates/layout.js";
import { template as menu } from "./templates/menu.js";
import { template as table } from "./templates/table.js";
import { template as form } from "./templates/form.js";

export class Application {
  constructor(store, urlFor = path => path) {
    this.urlFor = urlFor;
    this.store = store;
  }

  handle(message) {
    const { id, payload } = message;
    if (id === "init") return this.init();
    if (id === "go") return this.go(payload);
    if (id === "route") return this.route(payload);
    if (id === "load.products") return this.loaded("products", payload);
    if (id === "load.shops") return this.loaded("shops", payload);

    if (this.store.route?.area !== "admin") return [];
    if (id === "edit") return this.edit(payload);
    if (id === "save") return this.save(payload);
    if (id === "remove") return this.remove(payload);
    if (id === "cancel") return this.cancel();
    return [];
  }

  init() {
    return [
      this.set("products", { loaded: false, items: [] }),
      this.set("shops", { loaded: false, items: [] }),
      { type: "router", payload: null },
    ];
  }

  go(path) {
    return [{ type: "router", payload: path }];
  }

  route(path) {
    const routes = {
      "/market/products": { area: "market", name: "products" },
      "/market/shops":    { area: "market", name: "shops" },
      "/admin/products":  { area: "admin", name: "products" },
      "/admin/shops":     { area: "admin", name: "shops" },
    };
    if (!Object.hasOwn(routes, path)) path = "/market/products";

    const route = routes[path];
    const name = route.name;
    const list = this.store[name];
    const effects = [this.set("route", route), this.showMenu(route)];
    if (list.loaded) {
      effects.push(this.showTable(route, list.items));
    } else {
      effects.push({
        type: "http",
        payload: { id: "load." + name, path: name },
      });
    }
    return effects;
  }

  loaded(name, items) {
    if (this.store[name].loaded) return [];
    const effects = [this.set(name, { loaded: true, items })];
    const route = this.store.route;
    if (route.name === name) effects.push(this.showTable(route, items));
    return effects;
  }

  edit(index) {
    const name = this.store.route.name;
    const item = this.store[name].items[index];
    const nodes = form({
      ...item, index,
      products: name === "products",
      shops: name === "shops",
    });
    return [this.replace(nodes, ".records")];
  }

  save({ index, ...fields }) {
    const name = this.store.route.name;
    if (name === "products") {
      fields.price = Number(fields.price);
      fields.stock = Number(fields.stock);
    }
    const items = [...this.store[name].items];
    items[index] = { ...items[index], ...fields };
    return this.update(items);
  }

  remove(index) {
    const name = this.store.route.name;
    const items = this.store[name].items.filter((_, i) => i !== index);
    return this.update(items);
  }

  update(items) {
    const route = this.store.route;
    return [
      this.set(route.name, { loaded: true, items }),
      this.showTable(route, items),
    ];
  }

  cancel() {
    const route = this.store.route;
    return [this.showTable(route, this.store[route.name].items)];
  }

  showMenu({ area, name }) {
    const titles = { products: "Products", shops: "Shops" };
    const links = Object.keys(titles).map(key => ({
      label: titles[key],
      path: "/" + area + "/" + key,
      current: key === name ? "page" : null,
    }));
    const sitePath = "/market/" + name;
    return this.replace(layout({
      area, admin: area === "admin", market: area === "market",
      title: titles[name], path: "/" + area + "/" + name,
      sitePath, siteUrl: this.urlFor(sitePath),
      menu: menu({ links, market: area === "market", adminPath: "/admin/" + name }),
    }));
  }

  showTable({ area, name }, items) {
    const admin = area === "admin";
    const products = name === "products";
    const labels = products ? ["Name", "Price", "Stock"] : ["Name", "City", "Email"];
    const rows = items.map((item, index) => {
      const values = products
        ? [item.name, "$" + item.price.toFixed(2), item.stock]
        : [item.name, item.city, item.email];
      return { index, admin, cells: values.map(value => ({ value })) };
    });
    const nodes = table({
      columns: labels.map(label => ({ label })), rows, admin,
      empty: rows.length === 0, columnCount: admin ? 4 : 3,
    });
    return this.replace(nodes, ".records");
  }

  replace(nodes, target) {
    return { type: "dom", payload: { op: "replaceChildren", target, nodes } };
  }

  set(key, data) {
    return { type: "store", payload: { key, data } };
  }
}
