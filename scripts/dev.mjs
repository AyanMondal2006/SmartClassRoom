import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
const file = new URL("../server/.env", import.meta.url);
const port =
  process.env.PORT ||
  (existsSync(file) && parseEnv(readFileSync(file, "utf8")).PORT) ||
  "4000";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
let closing = false;
const children = [];
function stop(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function start(name) {
  const child = spawn(npm, ["run", "dev", "-w", name], {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, SMARTCLASSROOM_API_PORT: String(port) },
  });
  children.push(child);
  child.on("error", (err) => {
    console.error(err.message);
    stop(1);
  });
  child.on("exit", (code) => stop(code || 0));
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
start("server");
console.log("Waiting for the classroom API and database before starting Vite…");
const deadline = Date.now() + 90000;
while (!closing) {
  try {
    const r = await fetch("http://127.0.0.1:" + port + "/api/health", {
      signal: AbortSignal.timeout(1200),
    });
    if (r.ok && (await r.json()).status === "ok") {
      if (!closing) start("client");
      break;
    }
  } catch {
    // The API only starts listening after MongoDB and indexes are ready.
  }
  if (Date.now() > deadline) {
    console.error(
      "API startup timed out. Check the server error and MongoDB connection.",
    );
    stop(1);
    break;
  }
  await delay(450);
}
