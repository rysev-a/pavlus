import { mountGuide } from "./routing/mount.ts";
import { Guide } from "./routing/routes.ts";
import { openBook, openShelf } from "./start.ts";

const target = document.querySelector("#app")!;
const demo = new URLSearchParams(location.search).get("demo");
const prefix = "/guide/routing";

if (location.pathname === prefix || location.pathname.startsWith(prefix + "/"))
  mountGuide(target, new Guide(prefix));
else if (demo === "shelf") openShelf(target, false);
else if (demo === "catalog") openShelf(target, true);
else openBook(target);
