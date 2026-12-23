const page = document.documentElement;
const pins = JSON.parse(document.getElementById("modules").textContent);
let initial = document.getElementById("initial");
const cache = new Map();
let client;

async function decode(name, bytes, gzip) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !== pins[name])
    throw Error("Unexpected module: " + name);
  if (gzip) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    bytes = await new Response(stream).arrayBuffer();
  }
  if (name.endsWith(".wasm")) return WebAssembly.compile(bytes);
  const url = URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
  try {
    return (await import(url)).default;
  } finally {
    URL.revokeObjectURL(url);
  }
}
