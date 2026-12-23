import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import { example, files, root } from "./workshop-files.ts";
import { stageRuntime } from "./workshop-runtime.ts";

const exec = promisify(execFile);
const limit = 64 * 1024;
const absent = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

async function checkPath(path: string, dir = false) {
  try {
    const stat = await lstat(path);
    if (dir ? !stat.isDirectory() : !stat.isFile() || stat.size > limit)
      throw Error("Unexpected file or link in workshop. Check " + path);
    return true;
  } catch (e) {
    if (absent(e)) return false;
    throw e;
  }
}

// Only docs:dev installs this middleware. The terminal maps known commands to
// fixed argv. Editor contents go to files, never to a shell or the host build.
export function workshop(name = "orbit-workshop", host = "localhost:5198") {
  const parent = join(root, "output");
  const dir = join(parent, name);
  const config = join(example, "compose.yaml");
  const args = [
    "compose",
    "--ansi",
    "never",
    "--project-directory",
    dir,
    "--env-file",
    "/dev/null",
    "-p",
    "pavlus-" + name,
    "-f",
    config,
  ];
  const compose = (...command: string[]) =>
    exec("docker", [...args, ...command], {
      timeout: 120000,
      maxBuffer: 256 * 1024,
    });
  let running = false,
    busy = false,
    logs = "",
    offset = 0,
    generation = 0;
  let follow: ChildProcess | undefined;
  function detach() {
    follow?.kill();
    follow = undefined;
    running = false;
  }
  function attach() {
    detach();
    running = true;
    generation++;
    logs = "";
    offset = 0;
    const child = spawn("docker", [
      ...args,
      "logs",
      "--no-log-prefix",
      "--tail=50",
      "-f",
      "web",
    ]);
    follow = child;
    const append = (data: string) => {
      if (follow !== child) return;
      offset += data.length;
      logs = (logs + data).slice(-16000);
    };
    child.stdout.setEncoding("utf8").on("data", append);
    child.stderr.setEncoding("utf8").on("data", append);
    child.on("error", (e) => append(e.message));
    child.on("close", () => {
      if (follow === child) detach();
    });
  }
  const status = () => ({ running, logs, generation, offset });

  async function snapshot() {
    const saved: Record<string, string> = {};
    for (const path of [
      parent,
      dir,
      join(dir, "frontend"),
      join(dir, "backend"),
      join(dir, "runtime"),
    ])
      await checkPath(path, true);
    for (const file of files) {
      const path = join(dir, file);
      if (await checkPath(path)) saved[file] = await readFile(path, "utf8");
    }
    return saved;
  }

  async function prepare() {
    const runtime = join(dir, "runtime");
    if (!(await checkPath(runtime, true))) {
      const temp = await mkdtemp(join(dir, ".runtime-"));
      try {
        await stageRuntime(temp);
        await rename(temp, runtime);
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    }
    // A copy in the project also lets the developer run Compose in their terminal.
    const source = await readFile(config, "utf8");
    const path = join(dir, "compose.yaml");
    if (!(await checkPath(path))) await writeFile(path, source, { flag: "wx" });
    else if ((await readFile(path, "utf8")) !== source)
      throw Error(
        "compose.yaml differs from the workshop configuration. Check your local file.",
      );
  }

  async function perform(body: Record<string, unknown>) {
    if (body.action === "status") return {};
    if (busy) throw Error("The previous command is still running.");
    busy = true;
    try {
      const saved = await snapshot();
      if (body.action === "open") {
        if (!running && (await checkPath(join(dir, "compose.yaml")))) {
          const ps = await compose(
            "ps",
            "--status",
            "running",
            "--services",
          ).catch(() => null);
          if (ps?.stdout.split("\n").includes("web")) attach();
        }
        return { saved };
      }
      if (body.action === "save") {
        const { file, content, previous } = body;
        if (
          typeof file !== "string" ||
          !files.includes(file) ||
          typeof content !== "string" ||
          Buffer.byteLength(content) > limit
        )
          throw Error("Choose a workshop file up to 64 KB.");
        if (previous !== saved[file])
          throw Error(
            file + " changed on disk. Reload to see the current version.",
          );
        await mkdir(join(dir, file.split("/")[0]), { recursive: true });
        // The final file also makes the directory runnable from a normal terminal.
        if (files.every((entry) => entry === file || entry in saved))
          await prepare();
        const temp = join(dir, "." + randomUUID());
        await writeFile(temp, content, { flag: "wx" });
        await rename(temp, join(dir, file));
        return {
          output: (previous === undefined ? "Created " : "Saved ") + file,
        };
      }
      if (body.action !== "command") throw Error("Unknown action.");
      switch (body.command) {
        case "ls":
          return { output: Object.keys(saved).join("\n") || "No files yet." };
        case "docker compose up":
          if (files.some((file) => !(file in saved)))
            throw Error("Create all seven project files first.");
          await prepare();
          const restart = running;
          detach();
          logs = "";
          offset = 0;
          try {
            const result = await compose(
              "up",
              "-d",
              "--wait",
              "--wait-timeout",
              "45",
              ...(restart ? ["--force-recreate", "--no-deps", "web"] : []),
            );
            attach();
            return { output: (result.stdout + result.stderr).trim() };
          } catch (e) {
            logs =
              (
                await compose(
                  "logs",
                  "--tail=24",
                  "--no-log-prefix",
                  "web",
                ).catch(() => null)
              )?.stdout ?? "";
            offset = logs.length;
            await compose("stop", "-t", "1").catch(() => null);
            throw e;
          }
        case "docker compose stop":
          await compose("stop", "-t", "1");
          detach();
          return {
            output:
              "Preview, Node and PostgreSQL stopped. Your rows are saved.",
          };
        case "psql":
          if (!running) throw Error("Start the backend first.");
          const sql =
            "SELECT id, name, city FROM users ORDER BY id DESC LIMIT 20";
          const query = await compose(
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "orbit",
            "-c",
            sql,
          );
          return { output: sql + "\n" + query.stdout.trimEnd() };
        default:
          throw Error(
            "Available commands — ls, docker compose up, psql, docker compose stop",
          );
      }
    } finally {
      busy = false;
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if (
      req.method !== "POST" ||
      req.headers.host !== host ||
      req.headers.origin !== "http://" + host ||
      req.headers["content-type"] !== "application/json" ||
      !["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress ?? "",
      )
    ) {
      res.writeHead(403).end("{}");
      return;
    }
    try {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > limit * 4) throw Error("Request too large.");
      }
      const result = await perform(JSON.parse(raw));
      res.end(JSON.stringify({ ...result, ...status() }));
    } catch (e) {
      const error = (e as Error).message.slice(-3000);
      res.writeHead(400).end(JSON.stringify({ error, ...status() }));
    }
  }
  return { handle, detach };
}
