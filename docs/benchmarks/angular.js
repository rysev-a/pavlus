import { commands } from "./commands.js";
import "@angular/compiler";
import {
  ChangeDetectionStrategy,
  Component,
  enableProdMode,
  provideZonelessChangeDetection,
} from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";

enableProdMode();
class List {
  rows = [];
}
Component({
  selector: "bench-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template:
    "<ul>@for (row of rows; track row.id) { <li>{{ row.name }}</li> }</ul>",
})(List);

export async function mount(root, mode) {
  root.append(document.createElement("bench-list"));
  const app = await bootstrapApplication(List, {
    providers: [provideZonelessChangeDetection()],
  });
  const list = app.components[0];
  return commands(mode, (rows) => {
    list.instance.rows = rows;
    list.changeDetectorRef.detectChanges();
  });
}
