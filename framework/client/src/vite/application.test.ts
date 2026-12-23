import { test, expect, vi } from "vitest";
import { Component, compileApp } from "../../main.ts";
import { storeEffector } from "../plugins/store/mod.ts";
import { compileApplication, pavlus } from "./mod.ts";

const imports = `import {Component as Base,compileApp as plan} from "@pavlus/client";
import {storeEffector as db} from "@pavlus/client/plugins/store";`;
function compile(source: string) {
  const result = compileApplication(imports + source, "demo.ts")!;
  expect(result.map.mappings.length).toBeGreaterThan(0);
  return result;
}
function evaluate(code: string) {
  return Function(
    "plan",
    "db",
    "Base",
    '"use strict";' + code.replace(imports, "") + ";return result;",
  )(compileApp, storeEffector, Component);
}

test("plain handler dispatch matches the setup plan and keeps render explicit", () => {
  const source = `
    const edit = (m,s) => [db.set(["rows",m.index,"name"],s.rows[m.index].name+"!")];
    const result = plan({initial:{},view:{}, handlers:{
      edit, silent(_, {count}) {return [db.set("count",count+1)]}, empty:()=>[]
    },render:["edit","empty"]},);`;
  const result = compile(source);
  expect(result.handlers).toMatchObject([
    { id: "edit", reads: ["rows.*.name"], writes: ["rows.*.name"] },
    { id: "silent", reads: ["count"], writes: ["count"] },
    { id: "empty", reads: [], writes: [] },
  ]);
  expect(result.code).toContain("switch");
  const original = evaluate(source),
    built = evaluate(result.code);
  const state = { rows: [{ name: "Ada" }], count: 1 };
  for (const id of ["edit", "silent", "empty", "unknown", "constructor"]) {
    const message = { id, index: 0 };
    expect(built.app.dispatch(message, state)).toEqual(
      original.app.dispatch(message, state),
    );
  }
  expect(state.rows[0].name).toBe("Ada");
});
test("component specializations preserve receivers, wildcards, private helpers and overrides", () => {
  const source = `
    const change = patch=>db.merge(patch);
    class App extends Base{
      _secret(){return []}
      save(_,s){return [change({name:s.user?.name,dirty:true})]}
      "field.*"(m,s){return this.save(m,s)}
      "*"(m){return [db.set("unknown",m.id)]}
    }
    const result=new App();`;
  const result = compile(source);
  expect(result.handlers.map((h) => h.id)).toEqual(["save", "field.*", "*"]);
  for (const h of result.handlers.slice(0, 2))
    expect(h).toMatchObject({
      reads: ["user.name"],
      writes: ["dirty", "name"],
    });
  const app = evaluate(result.code),
    original = evaluate(source);
  const state = { user: { name: "Ada" } };
  for (const id of ["save", "field.x", "missing", "_secret", "constructor"])
    expect(app.dispatch({ id }, state)).toEqual(
      original.dispatch({ id }, state),
    );
  app.save = () => [];
  expect(app.dispatch({ id: "save" }, state)).toEqual([]);
});
test("destructuring, draft paths, dynamic writes, undo and opaque effects", () => {
  const result = compile(`
    class App extends Base<State>{
      toggle(_, {user:{name: label}}:State){return [db.merge("meta",{label})]}
      increment(){return [db.update(d=>{d.count++},{path:"meta"})]}
      field(m,s){return [db.set(m.key,s[m.key])]}
      undo(){return [db.undo()]}
      other(m,s){return external(s)}
    }`);
  expect(result.handlers).toMatchObject([
    { reads: ["user", "user.name"], writes: ["meta.label"] },
    { reads: ["meta.count"], writes: ["meta.count"] },
    { reads: ["*"], writes: ["*"] },
    { reads: [], writes: ["*"] },
    { reads: ["*"], writes: ["*"] },
  ]);
});
test("leave dynamic declarations, invalid render keys and shadowed imports to runtime", () => {
  for (const code of [
    "plan({handlers: {...a},render:[]})",
    'plan({handlers:{a},render:["b"]})',
    "plan({handlers:{a},render:dynamic})",
    "function f(plan){return plan({handlers:{a},render:[]})}",
    "plan({handlers:{get a(){return handler}},render:[]})",
  ])
    expect(compileApplication(imports + code, "demo.js")).toBeNull();
});
test("Vite analysis is opt-in and does not inject reports into browser bundles", () => {
  const onAnalysis = vi.fn();
  const plugin = pavlus({ applications: { onAnalysis } });
  const source =
    imports + 'class Demo extends Base {load(_,s){return [db.set("a",s.b)]}}';
  const ctx = {
    error(message: string): never {
      throw Error(message);
    },
  };
  expect(pavlus().transform.call(ctx, source, "app.ts")).toBeNull();
  expect(plugin.transform.call(ctx, source, "app.ts?raw")).toBeNull();
  expect(plugin.transform.call(ctx, source, "app.ts")?.code).not.toContain(
    "reads",
  );
  expect(onAnalysis).toHaveBeenCalledWith("app.ts", [
    { owner: "Demo", id: "load", reads: ["b"], writes: ["a"] },
  ]);
});

test("class fields, literal store effects and helper parameters are local to the handler", () => {
  const result = compile(`
    function patch(data){return db.merge(data)}
    class App extends Base{
      edit=(_,s)=>[ {plugin:"store",type:"set",path:"draft.name",value:s.user.name} ];
      load(){return [patch({loaded:true})]}
    }
  `);
  expect(result.handlers).toMatchObject([
    { id: "edit", reads: ["user.name"], writes: ["draft.name"] },
    { id: "load", reads: [], writes: ["loaded"] },
  ]);
});

test("an overridden getter is evaluated once before falling back to a wildcard", () => {
  const result = compile(`
    class App extends Base{ save(){return []} "*"(m){return [db.set("seen",m.id)]} }
    const result=new App();
  `);
  const app = evaluate(result.code);
  const get = vi.fn(() => null);
  Object.defineProperty(app, "save", { get });
  expect(app.dispatch({ id: "save" }, {})).toEqual([
    storeEffector.set("seen", "save"),
  ]);
  expect(get).toHaveBeenCalledTimes(1);
});
