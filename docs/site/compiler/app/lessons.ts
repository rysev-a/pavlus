/** The lessons, from a static line to composition. Each one adds one idea. */
export interface Change {
  label: string;
  next: Record<string, unknown>;
  /** Walk through `diff` line by line; otherwise it runs in one step. */
  fine?: boolean;
}

export interface Child {
  /** The name the template imports it under. */
  local: string;
  file: string;
  template: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** What is new in it, in a few words. */
  about: string;
  file: string;
  template: string;
  children?: Child[];
  state: Record<string, unknown>;
  changes: Change[];
  /** Lines whose chunks are taken one by one; the rest go line by line. */
  fine: number[];
  /** Show how the reads climb, node by node. */
  climb?: boolean;
  /** Write the update code field by field, not node by node. */
  slow?: boolean;
  /** The main ideas: step id → what to remember (HTML). */
  keys: Record<string, string>;
}

const ann = { id: 1, name: "Ann" };
const bob = { id: 2, name: "Bob" };
const bobby = { id: 2, name: "Bobby" };
const cid = { id: 3, name: "Cid" };
const dan = { id: 4, name: "Dan" };

export const LESSONS: Lesson[] = [
  {
    id: "static",
    title: "Static element",
    about: "a tag, a class, a text",
    file: "note.pavlus",
    template: `p.note Hello, world`,
    state: { name: "Ann" },
    changes: [{ label: "name: Ann → Bob", next: { name: "Bob" }, fine: true }],
    fine: [1],
    keys: {
      "static:1":
        "Each chunk fills exactly <b>one field</b> of one node. Nothing else is kept of the line.",
      nothing:
        "Static template, <b>no update code</b>. What cannot change costs nothing at run time.",
    },
  },
  {
    id: "text",
    title: "Text",
    about: "{name} and the first update",
    file: "hello.pavlus",
    template: `p Hello, {name}!`,
    state: { name: "Ann", age: 29 },
    changes: [
      { label: "name: Ann → Bob", next: { name: "Bob", age: 29 }, fine: true },
      {
        label: "age changes, the template does not read it",
        next: { name: "Bob", age: 30 },
        fine: true,
      },
    ],
    fine: [1],
    slow: true,
    keys: {
      "tokens:1:parts[1]":
        "Only the inside of a hole is split into <b>tokens</b>. Static text never is.",
      "reads:all":
        "A node <b>reads</b> the state fields its holes start from. This set decides when the node is checked.",
      "code:0:guard":
        "Every dynamic node starts with a <b>guard</b>: one <code>!==</code> per field it reads.",
      "run:1:g:0":
        "The guard is false, so <code>diff</code> never looks inside <code>&lt;p&gt;</code>.",
    },
  },
  {
    id: "attrs",
    title: "Attributes",
    about: "static, dynamic, mixed, class toggle",
    file: "link.pavlus",
    template: `a.link(rel="next" href=url title="Open {name}" class:active=isOpen) Open`,
    state: { url: "/users", name: "Users", isOpen: false },
    changes: [
      {
        label: "isOpen: false → true",
        next: { url: "/users", name: "Users", isOpen: true },
        fine: true,
      },
      {
        label: "url goes away",
        next: { url: null, name: "Users", isOpen: true },
      },
    ],
    fine: [1],
    slow: true,
    keys: {
      "code:0:attrs[1]":
        "One attribute, one <b>compare and patch</b>. <code>null</code> means “remove the attribute”.",
      "code:0:class":
        "Static classes and toggles are joined into <b>one</b> <code>class</code> value on both sides.",
    },
  },
  {
    id: "path",
    title: "Path",
    about: "user.address.city and items[0]",
    file: "path.pavlus",
    template: `p {user.address.city}
p First: {items[0].title}`,
    state: {
      user: { name: "Ann", address: { city: "Oslo" } },
      items: [{ title: "Tea" }],
    },
    changes: [
      {
        label: "the user moves to Rome",
        next: {
          user: { name: "Ann", address: { city: "Rome" } },
          items: [{ title: "Tea" }],
        },
        fine: true,
      },
      {
        label: "only the user's name changes",
        next: {
          user: { name: "Bob", address: { city: "Rome" } },
          items: [{ title: "Tea" }],
        },
        fine: true,
      },
    ],
    fine: [1, 2],
    slow: true,
    keys: {
      "data:1:parts[0]":
        "Tokens become a <b>tree</b>: each <code>.name</code> wraps what stands to its left.",
      "reads:all":
        "The reads keep only the <b>root</b> of a path: <code>user</code>, not <code>user.address.city</code>.",
      "run:1:t:1":
        "The guard said “maybe”, the compare says “no”: the two texts are equal, so there is <b>no patch</b>.",
    },
  },
  {
    id: "events",
    title: "Events",
    about: "@click sends a message",
    file: "button.pavlus",
    template: `button(@click=save) Save
button(@click.prevent=open(user.id, "card")) {user.name}`,
    state: { user: { id: 1, name: "Ann" } },
    changes: [
      {
        label: "another user: id 1 → 2",
        next: { user: { id: 2, name: "Bob" } },
        fine: true,
      },
    ],
    fine: [1, 2],
    slow: true,
    keys: {
      "data:1:events[0]":
        "An event is <b>data</b>: a message id and its arguments. There is no function in a template.",
      "code:2:events[0]":
        "The listener stays. Only the <b>message</b> it will send is replaced, with a <code>handler</code> patch.",
    },
  },
  {
    id: "if",
    title: "if / else",
    about: "branches between markers",
    file: "login.pavlus",
    template: `section
  if isLoading
    p Loading...
  else if error
    p.bad {error}
  else
    p Hello, {name}`,
    state: { isLoading: true, error: null, name: "Ann" },
    changes: [
      {
        label: "loading is over",
        next: { isLoading: false, error: null, name: "Ann" },
        fine: true,
      },
      {
        label: "same branch, name: Ann → Bob",
        next: { isLoading: false, error: null, name: "Bob" },
        fine: true,
      },
    ],
    fine: [2, 4, 6],
    slow: true,
    keys: {
      "split:6":
        "<code>else</code> makes no node. It adds a <b>branch</b> to the <code>if</code> above it.",
      "code:1:swap":
        "Another branch: <b>clear</b> between the markers and <b>insert</b> the new one, never a diff across branches.",
      "code:1:same":
        "The same branch: go inside and patch only what changed there.",
    },
  },
  {
    id: "graph",
    title: "Dependencies",
    about: "who reads what, and who is skipped",
    file: "profile.pavlus",
    template: `section
  h1 {title}
  div.box
    p.hint Your profile
    p(class:online=user.isOnline) {user.name}
    p {status}
  footer Made with pavlus`,
    state: {
      title: "Team",
      user: { name: "Ann", isOnline: false },
      status: "at lunch",
    },
    changes: [
      {
        label: "status: at lunch → back",
        next: {
          title: "Team",
          user: { name: "Ann", isOnline: false },
          status: "back",
        },
        fine: true,
      },
      {
        label: "title: Team → Crew",
        next: {
          title: "Crew",
          user: { name: "Ann", isOnline: false },
          status: "back",
        },
        fine: true,
      },
    ],
    fine: [],
    climb: true,
    keys: {
      "reads:0":
        "A parent reads <b>everything its children read</b>. That is why one false guard can skip a whole subtree.",
      nothing:
        "The hint and the footer read nothing: they do not exist in <code>diff</code> at all.",
      "code:2":
        "The text has the same reads as its <code>&lt;h1&gt;</code>, so it gets <b>no guard of its own</b>: the parent already asked.",
    },
  },
  {
    id: "list",
    title: "Lists",
    about: "for, key, and the four operations",
    file: "users.pavlus",
    template: `ul
  for user in users key user.id
    li {user.name}`,
    state: { users: [ann, bob, cid] },
    changes: [
      {
        label: "Bob is renamed",
        next: { users: [ann, bobby, cid] },
        fine: true,
      },
      {
        label: "Ann leaves, Dan comes, Cid goes first",
        next: { users: [cid, bobby, dan] },
        fine: true,
      },
    ],
    fine: [2],
    climb: true,
    slow: true,
    keys: {
      "data:2:key":
        "The <b>key</b> names an item. Ids of the nodes inside are built from it, not from the position.",
      "reads:1":
        "<code>user</code> is born in the loop, so it stops here. Outside, the loop reads only <code>users</code>.",
      "code:1:common":
        "This row reads only <code>user.name</code>. Reusing the user object skips the name comparison. A row that also displays its position must check the index too.",
      "run:1:o:1":
        "Removes come first, then the new order is built <b>from the end</b>: the node to insert before always exists.",
    },
  },
  {
    id: "compose",
    title: "Composition",
    about: "a template inside a template",
    file: "page.pavlus",
    template: `import Card from "./card.pavlus"

main
  h1 {title}
  +Card#card(name=user.name count=total)`,
    children: [
      {
        local: "Card",
        file: "card.pavlus",
        template: `div.card(@click=open)
  b {name}
  span {count} points`,
      },
    ],
    state: { title: "Team", user: { name: "Ann" }, total: 7 },
    changes: [
      {
        label: "total: 7 → 8",
        next: { title: "Team", user: { name: "Ann" }, total: 8 },
        fine: true,
      },
      {
        label: "title: Team → Crew",
        next: { title: "Crew", user: { name: "Ann" }, total: 8 },
        fine: true,
      },
    ],
    fine: [1, 5],
    slow: true,
    keys: {
      "split:5":
        "<code>+Card</code> is a node of the parent. The child's own nodes are not copied into it.",
      "code:3:child":
        "Composition is a <b>function call</b>: the parent's <code>diff</code> calls the child's <code>diff</code> with the old and the new props.",
      "run:0:e:0":
        "Two strings travel down: <code>/3</code> goes in front of the child's node ids, <code>card.</code> in front of its messages.",
    },
  },
  {
    id: "all",
    title: "All together",
    about: "branches, a keyed list, a child per item",
    file: "tasks.pavlus",
    template: `import Task from "./task.pavlus"

section.tasks
  h1 {title}
  if isEmpty
    p Nothing to do
  else
    ul
      for task in tasks key task.id
        +Task#task(key=task.id text=task.text done=task.done)
  footer {left} left`,
    children: [
      {
        local: "Task",
        file: "task.pavlus",
        template: `li(class:done=done)
  button(@click=toggle) ok
  span {text}`,
      },
    ],
    state: {
      title: "Today",
      isEmpty: false,
      left: 2,
      tasks: [
        { id: 1, text: "Tea", done: false },
        { id: 2, text: "Bread", done: false },
      ],
    },
    changes: [
      {
        label: "Tea is done",
        next: {
          title: "Today",
          isEmpty: false,
          left: 1,
          tasks: [
            { id: 1, text: "Tea", done: true },
            { id: 2, text: "Bread", done: false },
          ],
        },
        fine: true,
      },
      {
        label: "the list becomes empty",
        next: { title: "Today", isEmpty: true, left: 0, tasks: [] },
      },
    ],
    fine: [],
    climb: true,
    keys: {
      "run:0:apply":
        "A click on one task: <b>two patches</b>, and Bread was never compared inside.",
    },
  },
];
