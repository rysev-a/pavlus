import { compileApplication } from "./application.ts";
import type { HandlerAccess } from "./access.ts";
export { compileApplication };
export type { HandlerAccess };
import { parse } from "../template/parser.ts";
import { writeTemplateTypes } from "./declarations.ts";
import { compileTemplate, type Parser, type Warn } from "../compiler/mod.ts";
import { compileDirectTemplate } from "../direct/mod.ts";

/** The part of a Vite plugin we use (avoids depending on Vite's types). */
export interface PavlusVitePlugin {
  name: string;
  enforce: "pre";
  configResolved(config: { isProduction: boolean }): void;
  transform(
    this: {
      error(message: string): never;
      warn?(
        message: string,
        position?: number | { line: number; column: number },
      ): void;
    },
    code: string,
    id: string,
  ): { code: string; map: { mappings: string } } | null;
}

export interface PavlusPluginOptions {
  /** Compile static application handlers and optionally inspect their local paths. */
  applications?:
    | boolean
    | { onAnalysis(file: string, handlers: HandlerAccess[]): void };
  /**
   * More template syntaxes, by file extension (with the dot): each maps source
   * text to the template AST, e.g. `{ ".pug": parsePug }` from
   * `@pavlus/client/syntaxes`. They compile exactly like `.pavlus`.
   */
  syntaxes?: Record<string, Parser>;
  /** Write adjacent TypeScript declarations for native .pavlus views. */
  types?: boolean;
  /** File extension of templates. Default `.pavlus`. */
  extension?: string;
  /**
   * What templates compile to. `"vdom"` (default): `render`/`diff` for the
   * `dom` plugin. `"direct"`: one `create` for `createDirectDomPlugin()`
   * (see src/direct/README.md).
   */
  target?: "vdom" | "direct";
  /**
   * Module compiled templates import their runtime helpers from. Default
   * `@pavlus/client/runtime` (`.../direct/runtime` for `direct`).
   */
  runtime?: string;
}

/**
 * Vite plugin: compiles `*.pavlus` templates into modules that export the
 * pure functions `render(state)` and `diff(prev, next)` (and a default
 * `{ render, diff, meta }` view).
 */
export function pavlus(opts: PavlusPluginOptions = {}): PavlusVitePlugin {
  let production = false;
  const ext = opts.extension ?? ".pavlus";
  return {
    name: "pavlus",
    enforce: "pre",
    configResolved(config) {
      production = config.isProduction;
    },
    transform(code, id) {
      const [file, query = ""] = id.split("?");
      const alt = Object.keys(opts.syntaxes ?? {}).find((e) =>
        file.endsWith(e),
      );

      // `?raw`, `?url` and `?inline` want the file itself, not a compiled module.
      if (/(^|&)(raw|url|inline)(&|$)/.test(query)) return null;
      if (!file.endsWith(ext) && !alt) {
        if (
          !opts.applications ||
          file.includes("/node_modules/") ||
          !/\.[cm]?[jt]sx?$/.test(file)
        )
          return null;
        const result = compileApplication(code, file, opts.target !== "direct");
        if (!result) return null;
        if (typeof opts.applications === "object")
          opts.applications.onAnalysis(file, result.handlers);
        return { code: result.code, map: result.map };
      }
      const warn: Warn = (message, line) =>
        this.warn?.(message, { line, column: 1 });
      try {
        let parser = alt ? opts.syntaxes![alt] : undefined;
        if (
          opts.types &&
          !alt &&
          opts.target !== "direct" &&
          file.endsWith(".pavlus") &&
          !file.includes("/node_modules/")
        ) {
          parser = (source, options) => {
            const ast = parse(source, options);
            writeTemplateTypes(file, ast);
            return ast;
          };
        }
        // `mappings: ""` means "no source map". Without it Vite invents one that
        // maps the generated code onto itself (big, and it hides nothing). A real
        // map to the template would make DevTools show the template instead of
        // the generated render/diff, which is what you debug.
        return {
          code: (opts.target === "direct"
            ? compileDirectTemplate
            : compileTemplate)(code, {
            production,
            writeFields: opts.applications
              ? new URLSearchParams(query).get("pavlusFields")?.split(",")
              : undefined,
            filename: file,
            runtime: opts.runtime,
            parser,
            warn,
          }),
          map: { mappings: "" },
        };
      } catch (e) {
        return this.error(e instanceof Error ? e.message : String(e));
      }
    },
  };
}
