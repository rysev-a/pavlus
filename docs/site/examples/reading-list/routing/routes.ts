import {
  Component,
  type Message,
  type Route,
  type Routing,
  viewOf,
} from "@pavlus/client";
import { DomPlugin } from "@pavlus/client/plugins/dom";
import bookView from "./book.pavlus";
import guideView from "./guide.pavlus";
import home from "./home.pavlus";
import libraryView from "./library.pavlus";
import missing from "./missing.pavlus";
import { notes, overview } from "./pages.ts";

class Book extends Component {
  override view = bookView;
  override routing: Routing = {
    "/": { view: overview },
    "/notes": { view: notes },
    "*": { view: missing },
  };
}

class Library extends Component {
  override view = libraryView;
  override routing: Routing = {
    "/": { view: home },
    "/books/:id": { name: "book", component: new Book() },
    "*": { view: missing },
  };
}

export type State = { route: Route | null };

export class Guide extends Component<State> {
  override view = guideView;
  override routing: Routing;

  constructor(prefix: string) {
    super();
    this.routing = {
      [prefix]: { name: "library", component: new Library() },
    };
  }

  paint(message: Message) {
    const { prev, next } = message.payload as { prev: State; next: State };
    return [DomPlugin.update(viewOf(this)!.diff(prev, next))];
  }
}
