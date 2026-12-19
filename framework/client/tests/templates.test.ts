import { test, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { templateTypes } from "../src/compiler/mod.ts";

test("inference follows nested list aliases, key expressions, and payloads", () => {
  const { declaration } = templateTypes(`for group in groups key group.id
  for row, i in group.rows key row.id
    button(@click=edit(row.id,i)) {row.name}`);
  expect(declaration).toContain(
    'type TGroupShape = { "id": unknown; "rows": ReadonlyArray<{ "id": unknown; "name": TextValue }>',
  );
  expect(declaration).toContain('"groups": ReadonlyArray<TGroup>');
  expect(declaration).toContain('"edit": [');
  expect(declaration).toContain('["id"], number]');
});

function project() {
  const cwd = mkdtempSync(join(import.meta.dirname, ".templates-"));
  const write = (file: string, text: string) =>
    writeFileSync(join(cwd, file), text);
  const check = () =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, "../bin/pavlus.mjs"), "check"],
      { cwd, encoding: "utf8" },
    );
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        allowImportingTsExtensions: true,
        strict: true,
        types: [],
        allowArbitraryExtensions: true,
      },
      include: ["*.ts"],
    }),
  );
  return {
    cwd,
    write,
    check,
    dispose: () => rmSync(cwd, { recursive: true, force: true }),
  };
}

test("the documented users view typechecks with inferred types and with its contract", () => {
  const { write, check, dispose } = project();
  try {
    const readme = readFileSync(
      join(import.meta.dirname, "../README.md"),
      "utf8",
    );
    const guide = readme
      .split("## Typed templates")[1]
      .split("## How update works")[0];
    const [source, component, contract] = Array.from(
      guide.matchAll(/^```(?:ts|pavlus)\r?\n([\s\S]*?)^```/gm),
      (match) => match[1],
    );
    write("users.pavlus", source);
    write("users.ts", component);
    const inferred = check();
    expect(inferred.status, inferred.stderr).toBe(0);
    write("users.contract.ts", contract);
    const bound = check();
    expect(bound.status, bound.stderr).toBe(0);
  } finally {
    dispose();
  }
}, 15000);

test("generic props and handlers preserve object, field, tuple and DOM event types without a contract", () => {
  const { write, check, dispose } = project();
  try {
    write(
      "users.pavlus",
      `for user, i in users key user.id
  button(@click=edit(user)) {user.name}
  button(@click.stop=remove(user.id)) Delete
  button(@click=select(user,i)) Select
  input(@input=field(user))
  select(@change=field(user.id))
button(@click=all(users)) Select all`,
    );
    write("profile.pavlus", "div(@click=edit(user)) {user.name}");
    write(
      "verify.ts",
      `
      import {Component, type Click, type Input, type Change, type TextValue} from "@pavlus/client";
      import {template, type Props, type Handlers} from "./users.pavlus";
      import {template as profile, type Props as ProfileProps, type Handlers as ProfileHandlers} from "./profile.pavlus";
      type User={id:number; name:string; extra:boolean};
      class UsersViewProps implements Props<User> {
        users:User[]=[{id:7,name:"Ada",extra:true}];
      }
      class Users extends Component<Props<User>> implements Handlers<User> {
        edit({payload}:Click<User>){const checked:boolean=payload.extra; return []}
        remove({payload}:Click<number>){return []}
        select(m:Click<[User,number]>){return []}
        all(m:Click<readonly User[]>){return []}
        field(m:Input<User>|Change<number>){return []}
      }
      const data = new UsersViewProps();
      template.render(data);
      const user = data.users[0];
      profile.render({user} satisfies ProfileProps<User>);
      const table = {
        edit(message, state) {
          const id:"edit"=message.id;
          const kind:"click"=message.event.type;
          const flag:boolean=message.payload.extra;
          const previous:User=state.user;
          return [];
        },
      } satisfies ProfileHandlers<User>;
      const values:TextValue[]=["", 42, true, false, null, undefined];
      // @ts-expect-error a click with an argument must include its payload
      const empty:Click<User>={id:"edit",event:{type:"click"}};
      // @ts-expect-error a text binding requires a displayable value
      type Bad = Props<{id:number;name:{label:string}}>;
      // @ts-expect-error display objects by reading a specific field
      profile.render({user:{name:{label:"Ada"}}});
      // @ts-expect-error missing property used by the key
      template.diff(data,{users:[{name:"Ada"}]});
      // @ts-expect-error an input message is not a click
      const badEvent:Handlers<User>["edit"] = (m:Input<User>)=>[];
      // @ts-expect-error remove receives the ID
      const badPayload:Handlers<User>["remove"] = (m:Click<User>)=>[];
      // @ts-expect-error this field binding only accepts the whole object on input
      const wrongPair:Parameters<Handlers<User>["field"]>[0]={id:"field",event:{type:"change"},payload:user};
      // @ts-expect-error the edit handler is required
      const missing:ProfileHandlers<User>={};
    `,
    );
    const result = check();
    expect(result.status, result.stderr).toBe(0);
  } finally {
    dispose();
  }
}, 15000);

test("pavlus check reports event and text mismatches on their template lines", () => {
  const { write, check, dispose } = project();
  try {
    write("profile.pavlus", "div(@click=edit(user))\n  span {user.name}");
    write(
      "profile.contract.ts",
      `import type {Input} from "@pavlus/client";
      type User={name:{label:string}};
      export type State={user:User};
      export type Handlers={edit(msg:Input<User>):void};`,
    );
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/profile\.pavlus:1.*click/);
    expect(result.stderr).toMatch(/profile\.pavlus:2.*TextValue/);
  } finally {
    dispose();
  }
}, 15000);

test("pavlus check maps misspelled fields and handlers back to the template, checks typed replies and payloads", () => {
  const { cwd, write, check, dispose } = project();
  try {
    write(
      "product.contract.ts",
      `import type { Message, TypedHandler, Effect } from "@pavlus/client";
      export type State = { rows: {id:number; title:string}[] };
      export type Handlers = { save(msg: Message & {payload:number}):Effect[]; "filter.*"():Effect[] };`,
    );
    write(
      "product.pavlus",
      `for row in rows key row.id
  button(@click=saev(row.id)) {row.titel}
  button(@click=save("wrong")) Save`,
    );
    const bad = check();
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/product\.pavlus:2.*saev/);
    expect(bad.stderr).toMatch(/product\.pavlus:2.*titel/);
    expect(bad.stderr).toMatch(/product\.pavlus:3.*number/);
    write(
      "product.pavlus",
      `for row in rows key row.id
  button(@click=save(row.id)) {row.title}
  button(@click=filter.clear) Clear`,
    );
    write(
      "verify.ts",
      `import view,{type TemplateHandlers, type TemplateState} from "./product.pavlus";
      const data: TemplateState = {rows:[{id:7,title:"milk"}]};
      view.render(data);
      // @ts-expect-error numeric id is required
      view.diff(data,{rows:[{id:"bad",title:"milk"}]});
      const table: TemplateHandlers = {
        save(m) { const id:number=m.payload; return []; },
        "filter.clear"(){return [];}
      };
      // @ts-expect-error all local handlers must be present
      const missing:TemplateHandlers={save(){return []}};
      // @ts-expect-error plugin callback misspelled
      const typo: TemplateHandlers<TemplateState,{plugin:"api";type:"load";onSuccess:string}> = {save:()=>[{plugin:"api",type:"load",onSuccess:"saev"}],"filter.clear":()=>[]};`,
    );
    const ok = check();
    expect(ok.stderr).toBe("");
    expect(ok.status).toBe(0);
    expect(readFileSync(join(cwd, "product.d.pavlus.ts"), "utf8")).toContain(
      '["id"]',
    );
    write(
      "product.contract.ts",
      `import type {TypedHandler,Effect} from "@pavlus/client";
      export type State = { rows: {id:number; title:string}[] };
      export type Handlers = TypedHandler<{save:number;"filter.clear":void}, State, Effect>;`,
    );
    expect(check().stderr).toBe("");
    write(
      "parent.contract.ts",
      "export type State={amount:number}; export type Handlers={};",
    );
    write(
      "parent.pavlus",
      'import Product from "./product.pavlus"\n+Product#product(rows=amount)',
    );
    expect(check().stderr).toMatch(/parent\.pavlus:2.*number/);
  } finally {
    dispose();
  }
}, 15000);

test("opt-in Vite compilation regenerates declarations and preserves hand-written ones", async () => {
  const { pavlus } = await import("../src/vite/mod.ts");
  const cwd = mkdtempSync(join(import.meta.dirname, ".templates-"));
  const file = join(cwd, "page.pavlus");
  const output = join(cwd, "page.d.pavlus.ts");
  const plugin = pavlus({ types: true });
  const ctx = {
    error(message: string): never {
      throw Error(message);
    },
  };
  try {
    plugin.transform.call(ctx, "p {name}", file);
    expect(readFileSync(output, "utf8")).toContain('"name": TextValue');
    plugin.transform.call(ctx, "button(@click=go) Go", file);
    expect(readFileSync(output, "utf8")).toContain('"go": void');
    writeFileSync(output, "// custom");
    expect(() => plugin.transform.call(ctx, "p hi", file)).toThrow(
      "Refusing to overwrite",
    );
    expect(readFileSync(output, "utf8")).toBe("// custom");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
