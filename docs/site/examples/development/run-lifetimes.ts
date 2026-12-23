import { startBoard } from "./automatic-scope.ts";
import { startup } from "./startup.ts";
import { tryReplies } from "./lifetimes.ts";

console.log(startup(false));
console.log(startup(true));
console.table(tryReplies("reopen"));
console.table(tryReplies("replace"));

const app = startBoard((scope) => console.log("Finished", scope));
app.dispatch({ id: "card.7.save" });
app.dispatch({ id: "card.8.save" });
app.dispatch({ id: "close7" });
setTimeout(() => app.dispose(), 150);
