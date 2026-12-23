import { Component, type Message, type View } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import { httpEffector as http } from "@pavlus/client/plugins/http";
import { storeEffector as store } from "@pavlus/client/plugins/store";

export interface Project {
  id: number;
  name: string;
  updated_at: string;
}
export interface State {
  projects: Project[];
  error?: string;
}

export class Projects extends Component<State> {
  override view: View<State>;
  constructor(view: View<State>) {
    super();
    this.view = view;
  }

  load() {
    return [
      http.request({
        id: "list",
        url: "/projects",
        onSuccess: "loaded",
        onError: "failed",
      }),
    ];
  }

  loaded({ payload }: Message, state: State) {
    const { data } = payload as { data: State };
    if (state.error)
      return [store.set({ projects: data.projects }, { onSuccess: "paint" })];
    return [store.set("projects", data.projects, { onSuccess: "paint" })];
  }

  failed() {
    return [
      store.set("error", "Could not load projects. Try again.", {
        onSuccess: "paint",
      }),
    ];
  }

  paint({ payload }: Message) {
    const { prev, next } = payload as { prev: State; next: State };
    return [DomPlugin.update(this.view.diff(prev, next))];
  }
}
