import { readFileSync } from "node:fs";
import { compile } from "./src/compiler.ts";
import { readFlow } from "./src/graph.ts";

const file = process.argv[2] ?? "src/auth.scenario.json";
process.stdout.write(compile(readFlow(JSON.parse(readFileSync(file, "utf8")))));
