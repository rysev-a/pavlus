import { Component, createApp, type Message } from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import {
  createStorePlugin,
  storeEffector as store,
} from "@pavlus/client/plugins/store";
import {
  createHttpPlugin,
  httpEffector as http,
} from "@pavlus/client/plugins/http";
import view from "./users.pavlus";

interface State {
  loading: boolean;
  ready: boolean;
  users: { id: number; name: string }[];
  error: string;
}

const repaint = { onSuccess: "paint" };

class Users extends Component<State> {
  view = view;

  mounted() {
    return [
      store.merge({ loading: true }, repaint),
      http.request({
        id: "users",
        url: "/api/users",
        onSuccess: "loaded",
        onError: "failed",
      }),
    ];
  }

  loaded({ payload }: Message) {
    const { data } = payload as { data: State["users"] };
    return [store.merge({ loading: false, ready: true, users: data }, repaint)];
  }

  failed() {
    return [
      store.merge({ loading: false, error: "Could not load users." }, repaint),
    ];
  }

  remove({ payload }: Message, state: State) {
    const users = state.users.filter((u) => u.id !== payload);
    return [store.set("users", users, repaint)];
  }

  paint({ payload }: Message) {
    const { prev, next } = payload as { prev: State; next: State };
    return [DomPlugin.update(view.diff(prev, next))];
  }
}

export const users = createApp<State>({
  mount: "#app",
  app: new Users(),
  plugins: {
    store: createStorePlugin<State>({
      loading: false,
      ready: false,
      users: [],
      error: "",
    }),
    http: createHttpPlugin(),
    dom: new DomPlugin(),
  },
});
