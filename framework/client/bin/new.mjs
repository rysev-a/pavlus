import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { writeTemplateTypes } from "../src/vite/declarations.ts";

const types = ["frontend", "backend", "fullstack"];
const repo = resolve(import.meta.dirname, "../../..");
const help = `Usage: pavlus new [name] [options]

  --frontend               Vite and a page counter (default)
  --backend                Node.js JSON API
  --fullstack              Browser and API on one server
  --type <type>            Equivalent to one of the flags above
  --directory <path>       Create in a different new directory
  --defaults               Accept defaults without prompts
  --skip-install           Write files without running npm install
  --dry-run                Preview files without writing or installing
  -h, --help               Show this help

Example: pavlus new my-app --fullstack
Run npm ci in the Pavlus checkout first. Projects link to its local packages.`;

async function options(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      frontend: { type: "boolean" },
      backend: { type: "boolean" },
      fullstack: { type: "boolean" },
      type: { type: "string", multiple: true },
      directory: { type: "string" },
      defaults: { type: "boolean" },
      "skip-install": { type: "boolean" },
      "dry-run": { type: "boolean" },
    },
  });
  if (values.help) return;
  if (positionals.length > 1) throw Error("Provide one project name.");
  const selected = [
    ...types.filter((key) => values[key]),
    ...(values.type ?? []),
  ];
  if (selected.length > 1) throw Error("Choose only one project type.");
  let [name] = positionals;
  let [type] = selected;
  if (!values.defaults && process.stdin.isTTY && (!name || !type)) {
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      if (!name)
        name =
          (await prompt.question("Project name (my-app): ")).trim() || "my-app";
      if (!type) {
        const answer = (
          await prompt.question(
            "1 Frontend   2 Backend   3 Fullstack\nProject type (1): ",
          )
        ).trim();
        type = types[Number(answer || "1") - 1] ?? answer.toLowerCase();
      }
    } finally {
      prompt.close();
    }
  }
  if (!name && values.defaults) name = "my-app";
  if (
    !name ||
    !/^[a-z0-9][a-z0-9._-]*$/.test(name) ||
    name.length > 214 ||
    ["node_modules", "favicon.ico"].includes(name)
  )
    throw Error("Use a lowercase project name, for example: pavlus new my-app");
  type ??= "frontend";
  if (!types.includes(type))
    throw Error("Choose frontend, backend or fullstack.");
  const requested = resolve(values.directory ?? name);
  if (lstatSync(requested, { throwIfNoEntry: false }))
    throw Error(
      `Directory already exists: ${requested}. Choose a new directory.`,
    );
  // npm resolves file: dependencies from the physical project directory.
  let parent = dirname(requested);
  while (parent !== dirname(parent) && !existsSync(parent))
    parent = dirname(parent);
  const target = join(realpathSync(parent), relative(parent, requested));
  return {
    name,
    type,
    target,
    dry: values["dry-run"],
    install: !values["skip-install"],
  };
}

const json = (object) => JSON.stringify(object, null, 2) + "\n";
const read = (file) => readFileSync(file, "utf8");
const starter = (file) => read(join(import.meta.dirname, "starters", file));

function project({ name, type, target }) {
  const front = type !== "backend";
  const back = type !== "frontend";
  const full = type === "fullstack";
  // A checkout supplies the unpublished packages. Relative links work in
  // sibling directories too, without adding the project to the root workspaces.
  const packages = ["core", "paths", "debug-panel/engine", "client"];
  if (back) packages.push("server");
  const dependencies = {};
  for (const pkg of packages) {
    const folder = join(repo, "framework", pkg);
    if (!existsSync(join(folder, "package.json")))
      throw Error("Run pavlus new from the Pavlus source checkout.");
    const { name } = JSON.parse(read(join(folder, "package.json")));
    dependencies[name] =
      "file:" + relative(target, folder).split(sep).join("/");
  }
  const client = JSON.parse(read(join(repo, "framework/client/package.json")));
  const { typescript, vite } = client.devDependencies;
  const scripts = {
    dev: back
      ? "node --watch backend/main.ts" + (full ? " --dev" : "")
      : "vite frontend",
    typecheck: front ? "pavlus check" : "tsc --noEmit",
    build: "npm run typecheck" + (front ? " && vite build frontend" : ""),
    start: back ? "node backend/main.ts" : "vite preview frontend",
    test: back
      ? "node --test backend/api.test.ts"
      : "node --test frontend/counter.test.ts",
  };
  const entry = front ? "frontend/main.ts" : "backend/main.ts";
  const result = full
    ? "Open the printed URL and click **Say hello** to fetch `GET /api/hello` from the same server."
    : back
      ? "Open the printed URL to request `GET /api/hello`."
      : "Open the printed URL and click **Read a page**.";
  const files = {
    "package.json": json({
      name,
      version: "0.1.0",
      private: true,
      type: "module",
      scripts,
      dependencies,
      devDependencies: {
        "@types/node": client.devDependencies["@types/node"],
        typescript,
        ...(front && { vite }),
      },
    }),
    "tsconfig.json": json({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2023", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "Bundler",
        allowImportingTsExtensions: true,
        allowArbitraryExtensions: true,
        strict: true,
        noEmit: true,
        erasableSyntaxOnly: true,
        skipLibCheck: true,
        types: ["node"],
      },
      include: [front && "frontend", back && "backend"].filter(Boolean),
    }),
    ".gitignore": "node_modules/\ndist/\n*.d.pavlus.ts\n.env\n",
    "README.md": `# ${name}

This Pavlus ${type} app uses Node.js 24 and npm. Keep the Pavlus checkout
in place. The file dependencies in package.json link to its framework packages.

Run \`npm install\` if you skipped installation. Run \`npm run dev\` to develop.
${result}

Start editing \`${entry}\`.${full ? " The API lives in \`backend/main.ts\`." : ""}
Run \`npm test\` for the starter test and \`npm run typecheck\` for TypeScript checks.
Run \`npm run build\` and then \`npm start\` to try the production version.
`,
  };
  if (front) {
    files["frontend/index.html"] = starter("frontend/index.html").replace(
      "Page counter",
      name,
    );
    files["frontend/public/style.css"] = starter("frontend/public/style.css");
    files["frontend/vite.config.mjs"] = starter("frontend/vite.config.mjs");
    files["frontend/main.ts"] = full
      ? starter("fullstack/main.ts")
      : starter("frontend/main.ts");
    if (full)
      files["frontend/hello.pavlus"] = starter("fullstack/hello.pavlus");
    else {
      files["frontend/counter.pavlus"] = starter("frontend/counter.pavlus");
      files["frontend/counter.test.ts"] = starter("frontend/test-counter.ts");
    }
  }
  if (back) {
    files["backend/main.ts"] = starter(
      full ? "fullstack/server.ts" : "backend/main.ts",
    );
    files["backend/api.test.ts"] = starter("backend/test-api.ts");
  }
  return files;
}

export async function newProject(args) {
  const config = await options(args);
  if (!config) return console.log(help);
  const { target, type, dry, install } = config;
  const files = project(config);
  console.log(`${dry ? "Preview" : "Creating"} ${type} app in ${target}`);
  if (!dry) {
    mkdirSync(dirname(target), { recursive: true });
    mkdirSync(target);
  }
  for (const [file, text] of Object.entries(files)) {
    console.log("  " + file);
    if (file.endsWith(".pavlus"))
      console.log("  " + file.replace(/\.pavlus$/, ".d.pavlus.ts"));
    if (dry) continue;
    const path = join(target, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { flag: "wx" });
    if (file.endsWith(".pavlus")) writeTemplateTypes(path, text);
  }
  if (dry) return;
  const dir = relative(process.cwd(), target);
  const cd =
    "cd " +
    (/^[a-z0-9._/-]+$/i.test(dir) && !dir.startsWith("-")
      ? dir
      : JSON.stringify(dir.replace(/^-/, "./-")).replace(/[$`]/g, "\\$&"));
  if (install) {
    console.log("Installing dependencies…");
    const result = spawnSync("npm", ["install"], {
      cwd: target,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (result.status !== 0)
      throw Error(
        `npm install failed. Your files are ready. Retry with:\n  ${cd}\n  npm install`,
      );
  }
  console.log(
    `\nNext steps\n  ${cd}\n${install ? "" : "  npm install\n"}  npm run dev`,
  );
}
