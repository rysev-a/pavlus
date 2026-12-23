import "@angular/compiler";
import {
  ChangeDetectionStrategy,
  Component,
  enableProdMode,
  provideZonelessChangeDetection,
} from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { immutable } from "./model.js";

enableProdMode();

export async function mount(root, mode, initial) {
  class Dashboard {
    data = initial;
  }
  Component({
    selector: "bench-dashboard",
    standalone: true,
    changeDetection: ChangeDetectionStrategy.Eager,
    template: `
      <section class="traffic">
        <div class="metrics">
          <div>Requests<b>{{data.requests}}</b></div>
          <div>Online<b>{{data.online}}</b></div>
          <div>Latency<b>{{data.latency}} ms</b></div>
          <div>Errors<b>{{data.errors}}</b></div>
        </div>
        <div class="bars">
          @for (bar of data.bars; track bar.id) { <i [style.height.%]="bar.height"></i> }
        </div>
        @if (data.alert) { <aside>High error rate</aside> }
      </section>`,
  })(Dashboard);
  root.append(document.createElement("bench-dashboard"));
  const app = await bootstrapApplication(Dashboard, {
    providers: [provideZonelessChangeDetection()],
  });
  const component = app.components[0];
  return immutable(initial, mode, (data) => {
    component.instance.data = data;
    component.changeDetectorRef.detectChanges();
  });
}
