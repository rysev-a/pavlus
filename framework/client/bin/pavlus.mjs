#!/usr/bin/env node
import {
  existsSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { writeTemplateTypes } from "../src/vite/declarations.ts";

const [command, ...args] = process.argv.slice(2);
if (command === "new") {
  try {
    const { newProject } = await import("./new.mjs");
    await newProject(args);
  } catch (error) {
    console.error("pavlus new: " + error.message);
    process.exitCode = 1;
  }
} else if (command === "--help" || command === "-h" || !command) {
  console.log(`Usage: pavlus <command>

  new [name] [options]       Create a frontend, backend or fullstack app
  types [file.pavlus ...]    Generate template declarations
  check [file.pavlus ...]    Check templates and TypeScript

Run pavlus new --help for project options.`);
} else {
  templates();
}

function templates() {
  if (!["check", "types"].includes(command)) {
    console.error("Unknown command. Run pavlus --help for usage.");
    process.exit(1);
  }
  const project = resolve("tsconfig.json");
  if (command === "check" && !existsSync(project)) {
    console.error(
      "Run pavlus check in the application directory containing tsconfig.json.",
    );
    process.exit(1);
  }
  const files = args.length
    ? args
    : Array.from(
        globSync("**/*.pavlus", {
          exclude: [
            "**/node_modules/**",
            "**/dist/**",
            "**/build/**",
            "**/coverage/**",
          ],
        }),
      );
  if (!files.length) throw Error("No .pavlus templates found");
  const checked = [];
  for (const file of files) {
    try {
      const result = writeTemplateTypes(file, readFileSync(file, "utf8"));
      if (result.bound) checked.push(result);
      else if (command === "check")
        console.warn(
          file + " (inferred types only, no " + basename(result.contract) + ")",
        );
    } catch (error) {
      console.error(file + ": " + error.message);
      process.exitCode = 1;
    }
  }
  if (command === "check" && !process.exitCode) {
    const require = createRequire(project);
    const tsc = join(
      dirname(require.resolve("typescript/package.json")),
      "bin",
      "tsc",
    );
    const temp = mkdtempSync(resolve(".pavlus-check-"));
    try {
      const sourcePath = (file) =>
        JSON.stringify(relative(temp, resolve(file)).split(sep).join("/"));
      // A project may use files, include globs or TypeScript's implicit
      // defaults. Preserve its full source set when adding our check modules.
      const options = { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 };
      const show = spawnSync(
        process.execPath,
        [tsc, "-p", project, "--showConfig"],
        options,
      );
      if (show.error) throw show.error;
      if (show.status !== 0) throw Error(show.stdout + show.stderr);
      const { files = [] } = JSON.parse(show.stdout);
      const sources = files.map((file) => resolve(file));
      const mappings = [];
      for (const [i, { contract, checks, imports }] of checked.entries()) {
        const header = [
          'import type * as Pavlus from "@pavlus/client";',
          "import type { State, Handlers } from " + sourcePath(contract) + ";",
          "declare const state: State;",
          "declare const handlers: Pavlus.TemplateTargets<Handlers>;",
          // The helper exists only inside this check. Mirror the DOM plugin's
          // scalar, missing or tuple payload and retain literal event names.
          "declare function binding<I extends string, N extends string, const A extends unknown[]>(id:I, event:N, ...args:A): Pavlus.DomMessage<N, A extends [] ? undefined : A extends [infer P] ? P : A> & {id:I};",
          ...imports.map(
            ({ from }, j) =>
              "import child" +
              j +
              " from " +
              (from.startsWith(".")
                ? sourcePath(join(dirname(contract), from))
                : JSON.stringify(from)) +
              ";",
          ),
        ];
        mappings.push(header.length + 1);
        const output = join(temp, i + ".ts");
        sources.push(output);
        writeFileSync(
          output,
          [...header, ...checks.map((c) => c.code)].join("\n"),
        );
      }
      const config = join(temp, "tsconfig.json");
      writeFileSync(
        config,
        JSON.stringify({
          extends: project,
          compilerOptions: { noEmit: true, allowArbitraryExtensions: true },
          include: [],
          files: sources,
        }),
      );
      const result = spawnSync(
        process.execPath,
        [tsc, "-p", config, "--pretty", "false"],
        options,
      );
      if (result.error) throw result.error;
      const diagnostics = (result.stdout + result.stderr).replace(
        /\.pavlus-check-[\w-]+[/\\](\d+)\.ts\((\d+),\d+\)/g,
        (match, i, line) => {
          const source = checked[i];
          const check = source?.checks[line - mappings[i]];
          return check ? source.file + ":" + check.line : match;
        },
      );
      if (diagnostics) process.stderr.write(diagnostics);
      if (result.status !== 0) process.exitCode = 1;
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  if (!process.exitCode)
    console.log(
      files.length + " templates typed, " + checked.length + " with contracts",
    );
}
