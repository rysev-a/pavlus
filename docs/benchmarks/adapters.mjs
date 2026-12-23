import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import solid from "babel-preset-solid";
import { compileTemplate } from "@pavlus/client/compiler";
import { build } from "esbuild";
import { compile } from "svelte/compiler";

const read = (file) => readFileSync(file, "utf8");
export const packages = JSON.parse(read("package.json")).dependencies;
export const entries = [
  ["Angular", "@angular/core", "angular.js"],
  ["Pavlus", null, "pavlus.js"],
  ["React", "react", "react.jsx"],
  ["Solid", "solid-js", "solid.jsx"],
  ["Svelte", "svelte", "svelte.js"],
  ["Vue", "vue", "vue.js"],
];

export async function bundle(file, aot = false) {
  const { compileApplication } = aot ? await import("@pavlus/client/vite") : {};
  const result = await build({
    entryPoints: [file],
    write: false,
    globalName: "list",
    platform: "browser",
    bundle: true,
    minify: true,
    jsx: "automatic",
    define: {
      "process.env.NODE_ENV": '"production"',
      __VUE_OPTIONS_API__: "true",
      __VUE_PROD_DEVTOOLS__: "false",
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
      ngDevMode: "false",
    },
    plugins: [
      {
        name: "views",
        setup(build) {
          if (aot) build.onLoad({ filter: /commit\.js$/ }, ({ path }) => {
            const result = compileApplication(read(path), path);
            if (!result?.handlers.some((h) => h.id === "edit"))
              throw Error("Missing compiled edit route");
            return { contents: result.code };
          });
          build.onLoad({ filter: /\.pavlus$/ }, ({ path }) => ({
            contents: compileTemplate(read(path), { production: true }),
          }));
          build.onLoad({ filter: /\.svelte$/ }, ({ path }) => ({
            contents: compile(read(path), {
              filename: path,
              generate: "client",
              dev: false,
            }).js.code,
          }));
          build.onLoad({ filter: /solid\.jsx$/ }, ({ path }) => ({
            contents: transformSync(read(path), {
              presets: [solid],
              configFile: false,
              babelrc: false,
            }).code,
          }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}
